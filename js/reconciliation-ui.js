// Reconciliation UI Controller
let reconciliationService = null;
let currentReconciliationResults = null;

function initializeReconciliationUI() {
    // Initialize service
    reconciliationService = new CloudinaryReconciliationService();
    
    // Reconcile button
    document.getElementById('reconcile-btn').addEventListener('click', async () => {
        const settings = await loadSettings();
        
        if (!settings.cloudName || !settings.apiKey || !settings.apiSecret) {
            alert('Please configure Cloudinary settings first.');
            document.getElementById('settings-panel').classList.remove('hidden');
            return;
        }
        
        // Initialize Cloudinary
        initializeCloudinary(settings.cloudName, settings.apiKey, settings.apiSecret);
        
        // Show reconciliation panel
        document.getElementById('upload-panel').classList.add('hidden');
        document.getElementById('reconciliation-panel').classList.remove('hidden');
    });
    
    // Back button
    document.getElementById('reconcile-back-btn').addEventListener('click', () => {
        document.getElementById('reconciliation-panel').classList.add('hidden');
        document.getElementById('upload-panel').classList.remove('hidden');
    });
    
    // Confidence threshold slider
    const confidenceSlider = document.getElementById('confidence-threshold');
    const confidenceValue = document.getElementById('confidence-value');
    confidenceSlider.addEventListener('input', (e) => {
        confidenceValue.textContent = e.target.value;
    });
    
    // Start reconciliation
    document.getElementById('start-reconciliation').addEventListener('click', startReconciliation);
    
    // Apply sync
    document.getElementById('apply-sync').addEventListener('click', applySync);
    
    // Export buttons
    document.getElementById('export-csv').addEventListener('click', exportCSV);
    document.getElementById('export-json').addEventListener('click', exportJSON);
}

async function startReconciliation() {
    try {
        const selectedItems = await eagle.item.getSelected();
        
        // Resolve folder names for reconciliation
        const itemsWithFolders = await resolveFolderNames(selectedItems);
        
        if (itemsWithFolders.length === 0) {
            alert('No items selected. Please select items in Eagle first.');
            return;
        }
        
        // Get options
        const strategy = document.querySelector('input[name="match-strategy"]:checked').value;
        const confidenceThreshold = parseFloat(document.getElementById('confidence-threshold').value);
        const dryRun = document.getElementById('dry-run').checked;
        
        // Disable button during processing
        const startButton = document.getElementById('start-reconciliation');
        startButton.disabled = true;
        startButton.textContent = 'Analyzing...';
        
        // Run reconciliation
        currentReconciliationResults = await reconciliationService.reconcile(itemsWithFolders, {
            strategy,
            confidenceThreshold,
            dryRun
        });
        
        // Display results
        displayReconciliationResults(currentReconciliationResults);
        
        // Show results section
        document.getElementById('reconciliation-results').classList.remove('hidden');
        
        // Enable apply sync button if we have matches
        document.getElementById('apply-sync').disabled = 
            currentReconciliationResults.matches.length === 0 || !dryRun;
        
    } catch (error) {
        console.error('Reconciliation error:', error);
        alert('Failed to analyze items: ' + error.message);
    } finally {
        const startButton = document.getElementById('start-reconciliation');
        startButton.disabled = false;
        startButton.textContent = 'Start Analysis';
    }
}

function displayReconciliationResults(results) {
    // Update summary
    document.getElementById('total-items').textContent = results.summary.totalEagleItems;
    document.getElementById('matches-found').textContent = results.summary.matchesFound;
    document.getElementById('high-confidence').textContent = results.summary.highConfidence;
    document.getElementById('medium-confidence').textContent = results.summary.mediumConfidence;
    document.getElementById('low-confidence').textContent = results.summary.lowConfidence;
    
    // Display matches
    const matchesList = document.getElementById('matches-list');
    matchesList.innerHTML = '';
    
    if (results.matches.length === 0) {
        matchesList.innerHTML = '<div class="match-item">No matches found</div>';
        return;
    }
    
    results.matches.forEach(match => {
        const matchDiv = document.createElement('div');
        matchDiv.className = 'match-item';
        
        const confidenceClass = getConfidenceClass(match.confidence);
        
        matchDiv.innerHTML = `
            <div class="match-header">
                <strong>${match.eagleItem.name}</strong>
                <span class="match-confidence ${confidenceClass}">
                    ${(match.confidence * 100).toFixed(0)}% match
                </span>
            </div>
            <div class="match-details">
                <div>Cloudinary: ${match.cloudinaryResource.public_id}</div>
                <div>Match type: ${match.matchType}</div>
                ${match.tagDifferences.toAdd.length > 0 ? 
                    `<div class="tag-diff tags-to-add">Tags to add: ${match.tagDifferences.toAdd.join(', ')}</div>` : 
                    ''
                }
                ${match.tagDifferences.toRemove.length > 0 ? 
                    `<div class="tag-diff tags-to-remove">Tags to remove: ${match.tagDifferences.toRemove.join(', ')}</div>` : 
                    ''
                }
                ${match.tagDifferences.toAdd.length === 0 && match.tagDifferences.toRemove.length === 0 ?
                    '<div class="tag-diff">Tags already in sync</div>' :
                    ''
                }
                ${match.renamingInfo && match.renamingInfo.needsChange ? 
                    `<div class="rename-info">
                        ${match.renamingInfo.needsRename ? 
                            `<div class="rename-change">📝 Filename: ${match.renamingInfo.currentFilename} → ${match.renamingInfo.newFilename}</div>` : 
                            ''
                        }
                        ${match.renamingInfo.needsFolderMove ? 
                            `<div class="folder-change">📁 Folder: ${match.renamingInfo.currentFolder || '(root)'} → ${match.renamingInfo.newFolder || '(root)'}</div>` : 
                            ''
                        }
                    </div>` : 
                    ''
                }
            </div>
        `;
        
        matchesList.appendChild(matchDiv);
    });
}

function getConfidenceClass(confidence) {
    if (confidence >= 0.9) return 'confidence-high';
    if (confidence >= 0.7) return 'confidence-medium';
    return 'confidence-low';
}

async function applySync() {
    if (!currentReconciliationResults || currentReconciliationResults.matches.length === 0) {
        return;
    }
    
    // Get sync options
    const syncTags = document.getElementById('sync-tags').checked;
    const renameFiles = document.getElementById('rename-files').checked || 
                       document.getElementById('organize-folders').checked;
    
    // Count operations
    const matchCount = currentReconciliationResults.matches.length;
    const renameCount = currentReconciliationResults.matches.filter(m => 
        m.renamingInfo && m.renamingInfo.needsChange).length;
    
    // Build confirmation message
    let confirmMessage = `This will update ${matchCount} items in Cloudinary:\n`;
    if (syncTags) confirmMessage += `- Update tags\n`;
    if (renameFiles && renameCount > 0) confirmMessage += `- Rename/move ${renameCount} files\n`;
    confirmMessage += `\nContinue?`;
    
    if (!confirm(confirmMessage)) {
        return;
    }
    
    // Show progress
    document.getElementById('sync-progress').classList.remove('hidden');
    const syncLog = document.getElementById('sync-log');
    syncLog.innerHTML = '';
    
    // Disable buttons
    document.getElementById('apply-sync').disabled = true;
    
    try {
        // Apply updates with options
        const results = await reconciliationService.applyUpdates(
            currentReconciliationResults.matches,
            {
                applyTags: syncTags,
                applyRename: renameFiles
            },
            (current, total, match) => {
                // Update progress
                const percentage = (current / total) * 100;
                document.getElementById('sync-progress-fill').style.width = percentage + '%';
                
                // Log progress
                const logEntry = document.createElement('div');
                logEntry.className = `log-entry log-${match.status === 'synced' ? 'success' : 'error'}`;
                logEntry.textContent = `[${new Date().toLocaleTimeString()}] ${match.eagleItem.name} - ${match.status}`;
                syncLog.appendChild(logEntry);
                syncLog.scrollTop = syncLog.scrollHeight;
            }
        );
        
        // Complete progress
        document.getElementById('sync-progress-fill').style.width = '100%';
        
        // Show completion message
        let message = `Sync completed!\n✅ Success: ${results.success}\n❌ Failed: ${results.failed}`;
        if (results.renamed > 0) message += `\n📝 Renamed: ${results.renamed}`;
        if (results.tagsUpdated > 0) message += `\n🏷️ Tags Updated: ${results.tagsUpdated}`;
        alert(message);
        
        // Update Eagle items with sync status
        for (const match of currentReconciliationResults.matches) {
            if (match.status === 'synced') {
                const item = match.eagleItem;
                if (!item.metadata) item.metadata = {};
                item.metadata.cloudinarySyncDate = new Date().toISOString();
                item.metadata.cloudinaryPublicId = match.cloudinaryResource.public_id;
                
                // Also update URL field if not already set
                if (!item.url || !item.url.includes('cloudinary.com')) {
                    item.url = match.cloudinaryResource.secure_url || match.cloudinaryResource.url;
                }
                
                await item.save();
            }
        }
        
    } catch (error) {
        console.error('Sync error:', error);
        alert('Failed to sync items: ' + error.message);
    }
}

function exportCSV() {
    if (!currentReconciliationResults) {
        alert('No results to export');
        return;
    }
    
    const csv = reconciliationService.exportToCSV(currentReconciliationResults);
    downloadFile(csv, 'reconciliation-results.csv', 'text/csv');
}

function exportJSON() {
    if (!currentReconciliationResults) {
        alert('No results to export');
        return;
    }
    
    const json = reconciliationService.exportToJSON(currentReconciliationResults);
    downloadFile(json, 'reconciliation-results.json', 'application/json');
}

function downloadFile(content, filename, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

// Initialize when ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializeReconciliationUI);
} else {
    initializeReconciliationUI();
}