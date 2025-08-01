// Use Eagle's config storage or localStorage as fallback
const STORAGE_KEY = 'cloudinary_settings';

// Storage wrapper to handle different storage methods
const storageWrapper = {
    async set(key, value) {
        try {
            if (eagle && eagle.config && typeof eagle.config.set === 'function') {
                return await eagle.config.set(key, value);
            } else if (typeof localStorage !== 'undefined') {
                localStorage.setItem(key, JSON.stringify(value));
                return true;
            } else {
                return false;
            }
        } catch (error) {
            console.error('Storage set error:', error);
            throw error;
        }
    },
    
    async get(key) {
        try {
            if (eagle && eagle.config && typeof eagle.config.get === 'function') {
                return await eagle.config.get(key);
            } else if (typeof localStorage !== 'undefined') {
                const value = localStorage.getItem(key);
                return value ? JSON.parse(value) : null;
            }
            return null;
        } catch (error) {
            console.error('Storage get error:', error);
            return null;
        }
    }
};
const fs = require('fs');
const path = require('path');

let selectedItems = [];
let itemsToUpload = [];
let uploadedItems = [];

// Store plugin instance globally
let pluginInstance = null;

// Cache for folder ID to name mapping
let folderCache = {};
// Cache for folder hierarchy paths
let folderHierarchyCache = {};

// Safe wrapper for window management
function setWindowAlwaysOnTop(shouldStayOnTop) {
    try {
        // Try different possible API methods
        if (eagle && eagle.window && typeof eagle.window.setAlwaysOnTop === 'function') {
            eagle.window.setAlwaysOnTop(shouldStayOnTop);
            console.log('Set window always on top:', shouldStayOnTop);
        } else if (pluginInstance && pluginInstance.window && typeof pluginInstance.window.setAlwaysOnTop === 'function') {
            pluginInstance.window.setAlwaysOnTop(shouldStayOnTop);
            console.log('Set window always on top via plugin:', shouldStayOnTop);
        } else if (eagle && eagle.app && eagle.app.setAlwaysOnTop) {
            eagle.app.setAlwaysOnTop(shouldStayOnTop);
            console.log('Set window always on top via app:', shouldStayOnTop);
        } else {
            console.warn('Window.setAlwaysOnTop API not available');
            // Try alternative approach - use Eagle's window control if available
            if (window.eagle && window.eagle.setWindowAlwaysOnTop) {
                window.eagle.setWindowAlwaysOnTop(shouldStayOnTop);
            }
        }
    } catch (error) {
        console.error('Error setting window always on top:', error);
    }
}

eagle.onPluginCreate(async (plugin) => {
    console.log('Cloudinary Uploader Plugin initialized');
    pluginInstance = plugin;
    
    // Initialize UI first
    initializeUI();
    
    // Try to load from config file first
    await loadConfigFile(plugin);
    
    // Load saved settings and populate form
    await loadSettings();
});

async function loadConfigFile(plugin) {
    try {
        // Try multiple possible paths for the config file
        const possiblePaths = [
            path.join(plugin.path, 'config.json'),
            path.join(plugin.path, '..', 'config.json'),
            path.join(__dirname, 'config.json'),
            path.join(__dirname, '..', 'config.json'),
            './config.json'
        ];
        
        // Debug logging removed - set devTools: true in manifest.json if needed
        
        let configLoaded = false;
        
        for (const configPath of possiblePaths) {
            try {
                const configExists = await fs.promises.access(configPath).then(() => true).catch(() => false);
                
                if (configExists) {
                    console.log('Found config at:', configPath);
                    const configData = await fs.promises.readFile(configPath, 'utf8');
                    const config = JSON.parse(configData);
                    console.log('Config loaded:', config);
                    
                    // Save to storage
                    await storageWrapper.set(STORAGE_KEY, config);
                    console.log('Config saved to storage');
                    
                    // Initialize Cloudinary with the credentials
                    if (config.cloudName && config.apiKey && config.apiSecret) {
                        initializeCloudinary(config.cloudName, config.apiKey, config.apiSecret);
                    }
                    
                    configLoaded = true;
                    break;
                }
            } catch (err) {
                console.log('Could not read from path:', configPath, err.message);
            }
        }
        
        if (!configLoaded) {
            console.log('Config file not found in any of the expected locations');
            // Try using require as a fallback
            try {
                const config = require('../config.json');
                console.log('Config loaded via require:', config);
                await storageWrapper.set(STORAGE_KEY, config);
                if (config.cloudName && config.apiKey && config.apiSecret) {
                    initializeCloudinary(config.cloudName, config.apiKey, config.apiSecret);
                }
            } catch (requireErr) {
                console.log('Could not load config via require:', requireErr.message);
            }
        }
    } catch (error) {
        console.error('Error in loadConfigFile:', error);
    }
}

async function loadSettings() {
    try {
        // Use storage wrapper to load settings
        const settings = await storageWrapper.get(STORAGE_KEY);
        console.log('Loading settings from storage:', settings);
        
        if (settings) {
            // Make sure DOM elements exist before setting values
            const cloudNameEl = document.getElementById('cloud-name');
            const apiKeyEl = document.getElementById('api-key');
            const apiSecretEl = document.getElementById('api-secret');
            const uploadPresetEl = document.getElementById('upload-preset');
            
            if (cloudNameEl && settings.cloudName) {
                cloudNameEl.value = settings.cloudName;
            }
            if (apiKeyEl && settings.apiKey) {
                apiKeyEl.value = settings.apiKey;
            }
            if (apiSecretEl && settings.apiSecret) {
                apiSecretEl.value = settings.apiSecret;
            }
            if (uploadPresetEl && settings.uploadPreset !== undefined) {
                uploadPresetEl.value = settings.uploadPreset;
            }
            
            // Handle stay on top checkbox
            const stayOnTopEl = document.getElementById('stay-on-top');
            if (stayOnTopEl && settings.stayOnTop !== undefined) {
                stayOnTopEl.checked = settings.stayOnTop;
                // Apply the setting immediately
                if (settings.stayOnTop) {
                    setWindowAlwaysOnTop(true);
                }
            }
            
            return settings;
        }
        
        return {};
    } catch (error) {
        console.error('Error loading settings:', error);
        return {};
    }
}

async function saveSettings() {
    try {
        const cloudName = document.getElementById('cloud-name').value;
        const apiKey = document.getElementById('api-key').value;
        const apiSecret = document.getElementById('api-secret').value;
        const uploadPreset = document.getElementById('upload-preset').value;
        const stayOnTop = document.getElementById('stay-on-top').checked;
        
        // Validate required fields
        if (!cloudName || !apiKey || !apiSecret) {
            alert('Please fill in all required fields: Cloud Name, API Key, and API Secret');
            return;
        }
        
        // Save settings using Eagle's config.set
        const settings = {
            cloudName,
            apiKey,
            apiSecret,
            uploadPreset,
            stayOnTop
        };
        
        // Apply stay on top setting immediately
        setWindowAlwaysOnTop(stayOnTop);
        
        await storageWrapper.set(STORAGE_KEY, settings);
        
        alert('Settings saved successfully!');
        document.getElementById('settings-panel').classList.add('hidden');
        document.getElementById('upload-panel').classList.remove('hidden');
        
        // Re-initialize Cloudinary with new settings
        initializeCloudinary(cloudName, apiKey, apiSecret);
    } catch (error) {
        console.error('Error saving settings:', error);
        alert('Failed to save settings: ' + error.message);
    }
}

// Function to build complete folder hierarchy path
async function buildFolderHierarchy(folderId) {
    if (folderHierarchyCache[folderId]) {
        return folderHierarchyCache[folderId];
    }
    
    try {
        const pathParts = [];
        let currentFolderId = folderId;
        
        // Traverse up the folder hierarchy
        while (currentFolderId) {
            const folder = await eagle.folder.getById(currentFolderId);
            if (folder && folder.name) {
                pathParts.unshift(folder.name); // Add to beginning of array
                
                // Check if folder has a parent
                // Eagle folders might have a parent property or we need to check the structure
                if (folder.parent) {
                    currentFolderId = folder.parent;
                } else {
                    // Try to get parent from folder structure
                    // This might need adjustment based on Eagle's actual API
                    const allFolders = await eagle.folder.getAll();
                    const parentFolder = allFolders.find(f => 
                        f.children && f.children.some(child => child.id === currentFolderId)
                    );
                    currentFolderId = parentFolder ? parentFolder.id : null;
                }
            } else {
                break;
            }
        }
        
        const fullPath = pathParts.join('/');
        folderHierarchyCache[folderId] = fullPath;
        return fullPath;
        
    } catch (error) {
        console.error(`Error building hierarchy for folder ${folderId}:`, error);
        return folderId;
    }
}

// Function to resolve folder IDs to folder names and hierarchies
async function resolveFolderNames(items) {
    try {
        // Collect all unique folder IDs from all items
        const allFolderIds = new Set();
        items.forEach(item => {
            if (item.folders && Array.isArray(item.folders)) {
                item.folders.forEach(folderId => allFolderIds.add(folderId));
            }
        });
        
        // Convert to array
        const folderIds = Array.from(allFolderIds);
        
        // Get folder information for each ID
        for (const folderId of folderIds) {
            if (!folderCache[folderId]) {
                try {
                    // Use Eagle's folder API to get folder info
                    const folder = await eagle.folder.getById(folderId);
                    if (folder && folder.name) {
                        folderCache[folderId] = folder.name;
                        console.log(`Resolved folder ${folderId} to name: ${folder.name}`);
                    } else {
                        // If we can't get the folder name, use the ID as fallback
                        console.warn(`Could not get name for folder ${folderId}, using ID as fallback`);
                        folderCache[folderId] = folderId;
                    }
                } catch (err) {
                    console.warn(`Could not resolve folder name for ID ${folderId}:`, err);
                    folderCache[folderId] = folderId;
                }
            }
            
            // Build hierarchy for this folder
            if (!folderHierarchyCache[folderId]) {
                await buildFolderHierarchy(folderId);
            }
        }
        
        // Add resolved folder names and hierarchies to each item
        items.forEach(item => {
            if (item.folders && Array.isArray(item.folders)) {
                item.folderNames = item.folders.map(folderId => folderCache[folderId] || folderId);
                // Add full hierarchy paths
                item.folderHierarchies = item.folders.map(folderId => folderHierarchyCache[folderId] || folderId);
            } else {
                item.folderNames = [];
                item.folderHierarchies = [];
            }
        });
        
        return items;
    } catch (error) {
        console.error('Error resolving folder names:', error);
        return items;
    }
}

async function analyzeSelectedItems() {
    try {
        selectedItems = await eagle.item.getSelected();
        
        // Resolve folder names for all selected items
        selectedItems = await resolveFolderNames(selectedItems);
        
        if (selectedItems.length === 0) {
            alert('No items selected. Please select items in Eagle first.');
            return;
        }
        
        // Filter items that need upload (no cloudinary URL)
        itemsToUpload = [];
        uploadedItems = [];
        
        for (const item of selectedItems) {
            // Check if item has cloudinary URL in metadata, annotation, or URL field
            const hasCloudinaryUrl = item.metadata?.cloudinaryUrl || 
                                   item.annotation?.includes('cloudinary.com') ||
                                   item.url?.includes('cloudinary.com');
            
            if (hasCloudinaryUrl) {
                uploadedItems.push(item);
            } else {
                itemsToUpload.push(item);
            }
        }
        
        updateStats();
        displayItemsList();
        
        // Enable upload button if there are items to upload
        document.getElementById('upload-btn').disabled = itemsToUpload.length === 0;
        
    } catch (error) {
        console.error('Error analyzing items:', error);
        alert('Failed to analyze items: ' + error.message);
    }
}

async function startBatchUpload() {
    const settings = await loadSettings();
    
    if (!settings.cloudName || !settings.apiKey || !settings.apiSecret) {
        alert('Please configure Cloudinary settings first.');
        document.getElementById('settings-panel').classList.remove('hidden');
        return;
    }
    
    // Initialize Cloudinary
    initializeCloudinary(settings.cloudName, settings.apiKey, settings.apiSecret);
    
    // Show progress section
    document.getElementById('progress-section').classList.remove('hidden');
    document.getElementById('upload-btn').disabled = true;
    
    const uploadLog = document.getElementById('upload-log');
    uploadLog.innerHTML = '';
    
    let successCount = 0;
    let failCount = 0;
    
    // Resolve folder names for items to upload
    itemsToUpload = await resolveFolderNames(itemsToUpload);
    
    for (let i = 0; i < itemsToUpload.length; i++) {
        const item = itemsToUpload[i];
        updateProgress(i, itemsToUpload.length);
        
        try {
            const result = await uploadToCloudinary(item, settings.uploadPreset);
            
            // Update Eagle item with Cloudinary URL
            if (!item.metadata) item.metadata = {};
            item.metadata.cloudinaryUrl = result.secure_url;
            item.metadata.cloudinaryPublicId = result.public_id;
            item.metadata.cloudinaryUploadDate = new Date().toISOString();
            
            // Also add to annotation for easy viewing
            const cloudinaryInfo = `\n\nCloudinary URL: ${result.secure_url}`;
            item.annotation = (item.annotation || '') + cloudinaryInfo;
            
            // Set the URL field to the Cloudinary URL
            item.url = result.secure_url;
            
            // Save the item
            await item.save();
            
            successCount++;
            if (result.already_existed) {
                addLogEntry(`✅ ${item.name} - Already existed, tags updated`, 'info');
            } else {
                let message = `✅ ${item.name} - Uploaded successfully`;
                if (result.wasCompressed) {
                    const originalMB = (result.compressionInfo.originalSize / 1024 / 1024).toFixed(2);
                    const compressedMB = (result.compressionInfo.compressedSize / 1024 / 1024).toFixed(2);
                    message += ` (Compressed: ${originalMB}MB → ${compressedMB}MB, ${result.compressionInfo.compressionRatio}% reduction)`;
                }
                addLogEntry(message, 'success');
            }
            
        } catch (error) {
            failCount++;
            addLogEntry(`❌ ${item.name} - Failed: ${error.message}`, 'error');
            console.error('Upload error:', error);
        }
    }
    
    updateProgress(itemsToUpload.length, itemsToUpload.length);
    
    // Show completion message
    const message = `Upload completed!\n✅ Success: ${successCount}\n❌ Failed: ${failCount}`;
    alert(message);
    addLogEntry(message, 'info');
    
    // Re-analyze to update the lists
    await analyzeSelectedItems();
}

function updateProgress(current, total) {
    const percentage = (current / total) * 100;
    document.getElementById('progress-fill').style.width = percentage + '%';
    document.getElementById('progress-text').textContent = `${current} / ${total}`;
}

function addLogEntry(message, type = 'info') {
    const uploadLog = document.getElementById('upload-log');
    const entry = document.createElement('div');
    entry.className = `log-entry log-${type}`;
    entry.textContent = `[${new Date().toLocaleTimeString()}] ${message}`;
    uploadLog.appendChild(entry);
    uploadLog.scrollTop = uploadLog.scrollHeight;
}