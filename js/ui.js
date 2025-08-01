function initializeUI() {
    // Settings button
    document.getElementById('settings-btn').addEventListener('click', async () => {
        document.getElementById('settings-panel').classList.remove('hidden');
        document.getElementById('upload-panel').classList.add('hidden');
        // Reload settings when opening the panel
        await loadSettings();
    });
    
    // Back button
    document.getElementById('back-btn').addEventListener('click', () => {
        document.getElementById('settings-panel').classList.add('hidden');
        document.getElementById('upload-panel').classList.remove('hidden');
    });
    
    // Save settings button
    document.getElementById('save-settings').addEventListener('click', saveSettings);
    
    // Stay on top checkbox - apply immediately
    document.getElementById('stay-on-top').addEventListener('change', (e) => {
        // Use the safe wrapper function from main.js
        if (typeof setWindowAlwaysOnTop === 'function') {
            setWindowAlwaysOnTop(e.target.checked);
        } else {
            console.warn('setWindowAlwaysOnTop function not available');
        }
    });
    
    // Analyze button
    document.getElementById('analyze-btn').addEventListener('click', analyzeSelectedItems);
    
    // Upload button
    document.getElementById('upload-btn').addEventListener('click', startBatchUpload);
}

function updateStats() {
    document.getElementById('total-selected').textContent = selectedItems.length;
    document.getElementById('need-upload').textContent = itemsToUpload.length;
    document.getElementById('already-uploaded').textContent = uploadedItems.length;
}

function displayItemsList() {
    const container = document.getElementById('items-container');
    container.innerHTML = '';
    
    if (itemsToUpload.length > 0) {
        document.getElementById('items-list').classList.remove('hidden');
        
        itemsToUpload.forEach(item => {
            const itemDiv = document.createElement('div');
            itemDiv.className = 'item-card';
            
            // Build display info
            const tags = item.tags && item.tags.length > 0 ? item.tags.join(', ') : 'No tags';
            // Use full hierarchy if available, then folder names, then IDs
            const folders = item.folderHierarchies && item.folderHierarchies.length > 0 ? 
                item.folderHierarchies.join(' / ') :
                (item.folderNames && item.folderNames.length > 0 ? 
                    item.folderNames.join(' / ') : 
                    (item.folders && item.folders.length > 0 ? item.folders.join(' / ') : 'No folders'));
            
            itemDiv.innerHTML = `
                <div class="item-info">
                    <strong>${item.name}</strong>
                    <span class="item-meta">${item.ext} • ${formatFileSize(item.size)}</span>
                    <span class="item-tags">Tags: ${tags}</span>
                    <span class="item-folders">Folders: ${folders}</span>
                </div>
            `;
            container.appendChild(itemDiv);
        });
    } else {
        document.getElementById('items-list').classList.add('hidden');
    }
}

function formatFileSize(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}