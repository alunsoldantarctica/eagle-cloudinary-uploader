// Helper function to clean tag/folder names for Cloudinary
function cleanTagName(tag) {
    return tag.replace(/[^a-zA-Z0-9-_\s:]/g, '') // Remove special characters except spaces and colons
              .replace(/\s+/g, ' ') // Replace multiple spaces with single space
              .trim()
              .toLowerCase(); // Cloudinary tags are case-insensitive, so normalize
}

class CloudinaryReconciliationService {
    constructor() {
        this.matchingStrategies = {
            strict: this.strictMatch,
            fuzzy: this.fuzzyMatch,
            smart: this.smartMatch
        };
    }

    // Main reconciliation method
    async reconcile(eagleItems, options = {}) {
        const {
            strategy = 'smart',
            dryRun = true,
            confidenceThreshold = 0.7
        } = options;

        const results = {
            matches: [],
            noMatches: [],
            errors: [],
            summary: {
                totalEagleItems: eagleItems.length,
                matchesFound: 0,
                highConfidence: 0,
                mediumConfidence: 0,
                lowConfidence: 0,
                tagsUpdated: 0
            }
        };

        for (const eagleItem of eagleItems) {
            try {
                const match = await this.findCloudinaryMatch(eagleItem, strategy);
                
                if (match && match.confidence >= confidenceThreshold) {
                    const renamingInfo = this.calculateRenamingInfo(eagleItem, match.resource);
                    
                    results.matches.push({
                        eagleItem,
                        cloudinaryResource: match.resource,
                        confidence: match.confidence,
                        matchType: match.type,
                        tagDifferences: this.compareAndMergeTags(eagleItem, match.resource),
                        renamingInfo,
                        needsRename: renamingInfo.needsRename,
                        needsFolderMove: renamingInfo.needsFolderMove,
                        status: dryRun ? 'preview' : 'pending'
                    });
                    
                    results.summary.matchesFound++;
                    this.categorizeConfidence(match.confidence, results.summary);
                } else {
                    results.noMatches.push({
                        eagleItem,
                        reason: match ? 'Low confidence' : 'No match found'
                    });
                }
            } catch (error) {
                results.errors.push({
                    eagleItem,
                    error: error.message
                });
            }
        }

        return results;
    }

    // Find matching Cloudinary resource for an Eagle item
    async findCloudinaryMatch(eagleItem, strategy) {
        const matchingFunction = this.matchingStrategies[strategy] || this.smartMatch;
        
        // Extract base filename
        const baseFilename = this.extractBaseFilename(eagleItem.name);
        
        try {
            // Search Cloudinary for potential matches
            const searchResults = await cloudinary.search
                .expression(`public_id:${baseFilename}*`)
                .max_results(20)
                .execute();

            if (!searchResults.resources || searchResults.resources.length === 0) {
                return null;
            }

            // Apply matching strategy
            const matches = searchResults.resources.map(resource => {
                return matchingFunction.call(this, eagleItem, resource);
            }).filter(match => match !== null);

            // Return best match
            if (matches.length > 0) {
                return matches.reduce((best, current) => 
                    current.confidence > best.confidence ? current : best
                );
            }

            return null;
        } catch (error) {
            console.error('Error searching Cloudinary:', error);
            return null;
        }
    }

    // Extract base filename for matching
    extractBaseFilename(filename) {
        const nameWithoutExt = filename.replace(/\.[^/.]+$/, '');
        const lastUnderscoreIndex = nameWithoutExt.lastIndexOf('_');
        
        if (lastUnderscoreIndex > 0) {
            return nameWithoutExt.substring(0, lastUnderscoreIndex);
        }
        
        return nameWithoutExt;
    }

    // Strict matching - exact base filename match
    strictMatch(eagleItem, cloudinaryResource) {
        const eagleBase = this.extractBaseFilename(eagleItem.name);
        const cloudinaryBase = this.extractBaseFilename(
            cloudinaryResource.public_id.split('/').pop()
        );

        if (eagleBase === cloudinaryBase) {
            return {
                resource: cloudinaryResource,
                confidence: 1.0,
                type: 'strict'
            };
        }

        return null;
    }

    // Fuzzy matching - similar filenames
    fuzzyMatch(eagleItem, cloudinaryResource) {
        const eagleBase = this.extractBaseFilename(eagleItem.name).toLowerCase();
        const cloudinaryBase = this.extractBaseFilename(
            cloudinaryResource.public_id.split('/').pop()
        ).toLowerCase();

        // Calculate similarity
        const similarity = this.calculateSimilarity(eagleBase, cloudinaryBase);
        
        if (similarity > 0.7) {
            return {
                resource: cloudinaryResource,
                confidence: similarity,
                type: 'fuzzy'
            };
        }

        return null;
    }

    // Smart matching - combines multiple factors
    smartMatch(eagleItem, cloudinaryResource) {
        const scores = {
            filename: 0,
            fileSize: 0,
            dimensions: 0,
            uploadDate: 0
        };

        // Filename similarity
        const eagleBase = this.extractBaseFilename(eagleItem.name).toLowerCase();
        const cloudinaryBase = this.extractBaseFilename(
            cloudinaryResource.public_id.split('/').pop()
        ).toLowerCase();
        scores.filename = this.calculateSimilarity(eagleBase, cloudinaryBase) * 0.5;

        // File size similarity (if available)
        if (eagleItem.size && cloudinaryResource.bytes) {
            const sizeDiff = Math.abs(eagleItem.size - cloudinaryResource.bytes);
            const sizeRatio = sizeDiff / Math.max(eagleItem.size, cloudinaryResource.bytes);
            scores.fileSize = (1 - sizeRatio) * 0.2;
        }

        // Dimensions similarity
        if (eagleItem.width && eagleItem.height && 
            cloudinaryResource.width && cloudinaryResource.height) {
            const widthMatch = eagleItem.width === cloudinaryResource.width;
            const heightMatch = eagleItem.height === cloudinaryResource.height;
            scores.dimensions = (widthMatch && heightMatch) ? 0.2 : 0;
        }

        // Calculate total confidence
        const totalConfidence = Object.values(scores).reduce((sum, score) => sum + score, 0);

        if (totalConfidence > 0.5) {
            return {
                resource: cloudinaryResource,
                confidence: totalConfidence,
                type: 'smart',
                scores
            };
        }

        return null;
    }

    // Calculate string similarity (Levenshtein distance based)
    calculateSimilarity(str1, str2) {
        const longer = str1.length > str2.length ? str1 : str2;
        const shorter = str1.length > str2.length ? str2 : str1;
        
        if (longer.length === 0) {
            return 1.0;
        }
        
        const distance = this.levenshteinDistance(longer, shorter);
        return (longer.length - distance) / longer.length;
    }

    // Levenshtein distance implementation
    levenshteinDistance(str1, str2) {
        const matrix = [];
        
        for (let i = 0; i <= str2.length; i++) {
            matrix[i] = [i];
        }
        
        for (let j = 0; j <= str1.length; j++) {
            matrix[0][j] = j;
        }
        
        for (let i = 1; i <= str2.length; i++) {
            for (let j = 1; j <= str1.length; j++) {
                if (str2.charAt(i - 1) === str1.charAt(j - 1)) {
                    matrix[i][j] = matrix[i - 1][j - 1];
                } else {
                    matrix[i][j] = Math.min(
                        matrix[i - 1][j - 1] + 1,
                        matrix[i][j - 1] + 1,
                        matrix[i - 1][j] + 1
                    );
                }
            }
        }
        
        return matrix[str2.length][str1.length];
    }

    // Compare and merge tags
    compareAndMergeTags(eagleItem, cloudinaryResource) {
        const eagleTags = buildTagsFromItem(eagleItem);
        const cloudinaryTags = cloudinaryResource.tags || [];
        
        const toAdd = eagleTags.filter(tag => !cloudinaryTags.includes(tag));
        const toRemove = cloudinaryTags.filter(tag => !eagleTags.includes(tag));
        
        return {
            eagleTags,
            cloudinaryTags,
            toAdd,
            toRemove,
            merged: [...new Set([...cloudinaryTags, ...eagleTags])]
        };
    }

    // Categorize confidence levels
    categorizeConfidence(confidence, summary) {
        if (confidence >= 0.9) {
            summary.highConfidence++;
        } else if (confidence >= 0.7) {
            summary.mediumConfidence++;
        } else {
            summary.lowConfidence++;
        }
    }
    
    // Calculate renaming information
    calculateRenamingInfo(eagleItem, cloudinaryResource) {
        // Get current Cloudinary path and filename
        const currentPublicId = cloudinaryResource.public_id;
        const currentParts = currentPublicId.split('/');
        const currentFilename = currentParts[currentParts.length - 1];
        const currentFolder = currentParts.length > 1 ? currentParts.slice(0, -1).join('/') : '';
        
        // Get desired Eagle filename (without extension)
        const eagleNameWithoutExt = eagleItem.name.replace(/\.[^/.]+$/, '');
        
        // Get desired folder path from resolved folder hierarchy
        let desiredFolder = '';
        if (eagleItem.folderHierarchies && eagleItem.folderHierarchies.length > 0) {
            // Use the first (most specific) folder hierarchy
            const hierarchyPath = eagleItem.folderHierarchies[0];
            // Clean each part of the folder path for use as Cloudinary folder
            desiredFolder = hierarchyPath.split('/').map(part => cleanTagName(part)).join('/');
        } else if (eagleItem.folderNames && eagleItem.folderNames.length > 0) {
            // Fallback to simple folder names
            const folderPath = eagleItem.folderNames[0];
            desiredFolder = cleanTagName(folderPath);
        }
        
        // Calculate new public ID (just the filename, no folder path)
        const newPublicId = eagleNameWithoutExt;
        
        // Calculate display name (just the filename, no folder path allowed)
        const newDisplayName = eagleNameWithoutExt;
        
        // Check if rename is needed
        const needsRename = currentFilename !== eagleNameWithoutExt;
        const needsFolderMove = currentFolder !== desiredFolder;
        
        return {
            currentPublicId,
            currentFilename,
            currentFolder,
            newPublicId,
            newFilename: eagleNameWithoutExt,
            newFolder: desiredFolder,
            newDisplayName,
            needsRename,
            needsFolderMove,
            needsChange: needsRename || needsFolderMove
        };
    }

    // Apply tag updates and renaming to Cloudinary
    async applyUpdates(matches, options = {}, progressCallback) {
        const { applyRename = false, applyTags = true } = options;
        
        const results = {
            success: 0,
            failed: 0,
            renamed: 0,
            tagsUpdated: 0,
            errors: []
        };

        for (let i = 0; i < matches.length; i++) {
            const match = matches[i];
            
            if (progressCallback) {
                progressCallback(i, matches.length, match);
            }

            try {
                let currentPublicId = match.cloudinaryResource.public_id;
                
                // Apply rename/move if needed and enabled
                if (applyRename && match.renamingInfo && match.renamingInfo.needsChange) {
                    const renameResult = await renameCloudinaryAsset(
                        currentPublicId,
                        match.renamingInfo.newPublicId,
                        match.renamingInfo.newDisplayName
                    );
                    currentPublicId = match.renamingInfo.newPublicId;
                    match.cloudinaryResource.public_id = currentPublicId;
                    match.cloudinaryResource.secure_url = renameResult.secure_url;
                    results.renamed++;
                }
                
                // Apply tag updates if enabled
                if (applyTags) {
                    const updatedTags = match.tagDifferences.merged;
                    await updateCloudinaryTags(currentPublicId, updatedTags);
                    results.tagsUpdated++;
                }
                
                match.status = 'synced';
                results.success++;
            } catch (error) {
                match.status = 'error';
                match.error = error.message;
                results.failed++;
                results.errors.push({
                    match,
                    error: error.message
                });
            }
        }

        return results;
    }
    
    // Legacy method for backwards compatibility
    async applyTagUpdates(matches, progressCallback) {
        return this.applyUpdates(matches, { applyRename: false, applyTags: true }, progressCallback);
    }

    // Export results to CSV
    exportToCSV(results) {
        const headers = [
            'Eagle Name',
            'Eagle ID',
            'Cloudinary Public ID',
            'New Public ID',
            'Needs Rename',
            'Needs Folder Move',
            'Confidence Score',
            'Match Type',
            'Tags to Add',
            'Tags to Remove',
            'Status'
        ].join(',');

        const rows = results.matches.map(match => {
            return [
                `"${match.eagleItem.name}"`,
                match.eagleItem.id,
                match.cloudinaryResource.public_id,
                match.renamingInfo ? match.renamingInfo.newPublicId : '',
                match.needsRename ? 'Yes' : 'No',
                match.needsFolderMove ? 'Yes' : 'No',
                match.confidence.toFixed(2),
                match.matchType,
                `"${match.tagDifferences.toAdd.join(', ')}"`,
                `"${match.tagDifferences.toRemove.join(', ')}"`,
                match.status
            ].join(',');
        });

        return [headers, ...rows].join('\n');
    }

    // Export results to JSON
    exportToJSON(results) {
        return JSON.stringify(results, null, 2);
    }
}

// Export for use in main.js
if (typeof module !== 'undefined' && module.exports) {
    module.exports = CloudinaryReconciliationService;
}