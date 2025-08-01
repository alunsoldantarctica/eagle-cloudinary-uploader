const cloudinary = require('cloudinary').v2;
const fsPromises = require('fs').promises;

function initializeCloudinary(cloudName, apiKey, apiSecret) {
    cloudinary.config({
        cloud_name: cloudName,
        api_key: apiKey,
        api_secret: apiSecret,
        secure: true
    });
}

// Helper function to clean tag names for Cloudinary
function cleanTagName(tag) {
    return tag.replace(/[^a-zA-Z0-9-_\s:]/g, '') // Remove special characters except spaces and colons
              .replace(/\s+/g, ' ') // Replace multiple spaces with single space
              .trim()
              .toLowerCase(); // Cloudinary tags are case-insensitive, so normalize
}

// Helper function to clean folder names for Cloudinary paths
function cleanFolderName(folderName) {
    return folderName.replace(/[^a-zA-Z0-9-_\s]/g, '') // Remove special characters
                     .replace(/\s+/g, '_') // Replace spaces with underscores for folder paths
                     .replace(/_+/g, '_') // Remove duplicate underscores
                     .trim();
}

// Helper function to extract base filename for matching
function getBaseFilename(filename) {
    // Remove extension
    const nameWithoutExt = filename.replace(/\.[^/.]+$/, '');
    // Find the last underscore
    const lastUnderscoreIndex = nameWithoutExt.lastIndexOf('_');
    if (lastUnderscoreIndex > 0) {
        // Return everything before the last underscore
        return nameWithoutExt.substring(0, lastUnderscoreIndex);
    }
    return nameWithoutExt;
}

// Search for existing image in Cloudinary by filename pattern
async function searchExistingImage(item) {
    try {
        const baseFilename = getBaseFilename(item.name);
        console.log('Searching for existing image with base filename:', baseFilename);
        
        // Search for images with similar public_id
        // Cloudinary search API allows for prefix matching
        const searchResults = await cloudinary.search
            .expression(`public_id:${baseFilename}*`)
            .max_results(10)
            .execute();
        
        if (searchResults.resources && searchResults.resources.length > 0) {
            // Find the best match - prefer exact base filename match
            const exactMatch = searchResults.resources.find(resource => {
                const resourceBase = getBaseFilename(resource.public_id.split('/').pop());
                return resourceBase === baseFilename;
            });
            
            return exactMatch || searchResults.resources[0];
        }
        
        return null;
    } catch (error) {
        console.error('Error searching for existing image:', error);
        return null;
    }
}

// Update tags for existing Cloudinary image
async function updateCloudinaryTags(publicId, newTags) {
    try {
        console.log('Updating tags for:', publicId, 'with tags:', newTags);
        
        // Cloudinary's update API
        const result = await cloudinary.uploader.explicit(publicId, {
            type: 'upload',
            tags: newTags
        });
        
        return result;
    } catch (error) {
        console.error('Error updating Cloudinary tags:', error);
        throw error;
    }
}

// Rename/move Cloudinary asset
async function renameCloudinaryAsset(oldPublicId, newPublicId, displayName = null) {
    try {
        console.log('Renaming Cloudinary asset from:', oldPublicId, 'to:', newPublicId);
        
        // Use Cloudinary's rename API for public_id change
        const result = await cloudinary.uploader.rename(oldPublicId, newPublicId, {
            overwrite: false,
            invalidate: true
        });
        
        // If display name is provided, update it using explicit API
        if (displayName) {
            console.log('Updating display name to:', displayName);
            await cloudinary.uploader.explicit(newPublicId, {
                type: 'upload',
                display_name: displayName
            });
        }
        
        return result;
    } catch (error) {
        console.error('Error renaming Cloudinary asset:', error);
        throw error;
    }
}

// Get the desired folder path for an Eagle item
function getDesiredFolderPath(item) {
    // Prefer full hierarchy if available
    if (item.folderHierarchies && item.folderHierarchies.length > 0) {
        // Use the first (most specific) folder hierarchy
        const hierarchyPath = item.folderHierarchies[0];
        // Clean each part of the folder path for use as Cloudinary folder
        return hierarchyPath.split('/').map(part => cleanFolderName(part)).join('/');
    } else if (item.folderNames && item.folderNames.length > 0) {
        // Fallback to simple folder names
        const folderPath = item.folderNames[0];
        // Clean the folder name for use as Cloudinary folder
        return cleanFolderName(folderPath);
    }
    return null;
}

// Build tags array from Eagle item
function buildTagsFromItem(item) {
    const allTags = [];
    
    // Add Eagle tags
    if (item.tags && Array.isArray(item.tags)) {
        allTags.push(...item.tags.map(tag => cleanTagName(tag)));
    }
    
    // Add Eagle folders as hierarchical tags using full hierarchy
    if (item.folderHierarchies && Array.isArray(item.folderHierarchies)) {
        // For each folder hierarchy path, create tags for each level
        item.folderHierarchies.forEach(hierarchyPath => {
            // Split the path by / to get each level
            const folderParts = hierarchyPath.split('/');
            
            // Add each folder level as a separate tag
            folderParts.forEach(folderName => {
                if (folderName && folderName.trim() !== '') {
                    allTags.push(cleanTagName(folderName));
                }
            });
        });
    } else if (item.folderNames && Array.isArray(item.folderNames)) {
        // Fallback to simple folder names if hierarchies not available
        item.folderNames.forEach(folderName => {
            if (folderName && folderName.trim() !== '') {
                allTags.push(cleanTagName(folderName));
            }
        });
    } else if (item.folders && Array.isArray(item.folders)) {
        // Fallback to folder IDs if nothing else available
        allTags.push(...item.folders.map(folder => cleanTagName(folder)));
    }
    
    // Remove duplicates
    return [...new Set(allTags)];
}

async function uploadToCloudinary(item, uploadPreset = null) {
    try {
        // First check if image already exists in Cloudinary
        const existingImage = await searchExistingImage(item);
        
        if (existingImage) {
            console.log('Image already exists in Cloudinary, updating tags and display name');
            
            // Build tags from Eagle item
            const uniqueTags = buildTagsFromItem(item);
            
            // Update tags on existing image
            const result = await updateCloudinaryTags(existingImage.public_id, uniqueTags);
            
            // Update display name as well (just the filename, no folder path)
            const displayName = item.name;
            
            await cloudinary.uploader.explicit(existingImage.public_id, {
                type: 'upload',
                display_name: displayName
            });
            
            // Return the updated resource info
            return {
                ...result,
                already_existed: true,
                action: 'tags_and_display_name_updated'
            };
        }
        
        // Image doesn't exist, proceed with upload
        const uniqueTags = buildTagsFromItem(item);
        
        // Get the display name (just the filename, no folder path)
        const folderPath = getDesiredFolderPath(item);
        const displayName = item.name;
        
        // Prepare upload options - using context instead of metadata
        const uploadOptions = {
            resource_type: 'auto',
            tags: uniqueTags,
            display_name: displayName,
            context: {
                eagle_id: item.id,
                eagle_name: item.name,
                eagle_rating: item.rating || 0,
                eagle_folder: item.folderHierarchies?.join(',') || item.folderNames?.join(',') || item.folders?.join(',') || '',
                eagle_annotation: item.annotation || '',
                eagle_dimensions: `${item.width}x${item.height}`,
                eagle_size: item.size || 0,
                eagle_extension: item.ext || ''
            }
        };
        
        console.log('Uploading with tags:', uniqueTags);
        
        // Add upload preset if provided
        if (uploadPreset) {
            uploadOptions.upload_preset = uploadPreset;
        } else {
            // If no preset, set public_id based on Eagle item (without folder path)
            const timestamp = Date.now();
            const safeName = item.name.replace(/[^a-zA-Z0-9-_]/g, '_');
            
            // Set public_id without folder path
            uploadOptions.public_id = `${safeName}_${item.id}_${timestamp}`;
            
            // Set folder separately if available
            if (folderPath) {
                uploadOptions.folder = folderPath;
            }
        }
        
        // Get file stats to ensure file exists
        const stats = await fsPromises.stat(item.filePath);
        if (!stats.isFile()) {
            throw new Error('Invalid file path');
        }
        
        // Check if compression is needed
        // Get compression function from window (should be loaded by now)
        const compressImageIfNeeded = window.compressImageIfNeeded || ((path) => ({ path, compressed: false, originalSize: stats.size, compressedSize: stats.size }));
        const compressionResult = await compressImageIfNeeded(item.filePath);
        const uploadPath = compressionResult.path;
        
        // Add compression info to context if file was compressed
        if (compressionResult.compressed) {
            uploadOptions.context.compressed = 'true';
            uploadOptions.context.original_size = compressionResult.originalSize;
            uploadOptions.context.compressed_size = compressionResult.compressedSize;
            uploadOptions.context.compression_ratio = compressionResult.compressionRatio;
            
            console.log(`File compressed: ${compressionResult.compressionRatio}% reduction`);
        }
        
        // Upload to Cloudinary
        return new Promise((resolve, reject) => {
            cloudinary.uploader.upload(uploadPath, uploadOptions, async (error, result) => {
                // Clean up compressed file if needed
                if (compressionResult.compressed && window.cleanupCompressedFile) {
                    await window.cleanupCompressedFile(compressionResult.path);
                }
                
                if (error) {
                    reject(error);
                } else {
                    resolve({
                        ...result,
                        already_existed: false,
                        action: 'uploaded',
                        wasCompressed: compressionResult.compressed,
                        compressionInfo: compressionResult.compressed ? {
                            originalSize: compressionResult.originalSize,
                            compressedSize: compressionResult.compressedSize,
                            compressionRatio: compressionResult.compressionRatio
                        } : null
                    });
                }
            });
        });
        
    } catch (error) {
        console.error('Cloudinary upload error:', error);
        throw error;
    }
}

// Make functions globally available for reconciliation service
if (typeof window !== 'undefined') {
    window.renameCloudinaryAsset = renameCloudinaryAsset;
    window.updateCloudinaryTags = updateCloudinaryTags;
}