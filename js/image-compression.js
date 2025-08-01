const Jimp = require('jimp');
const path = require('path');
const os = require('os');
const fsPromises = require('fs').promises;

// Maximum file size allowed by Cloudinary (10MB)
const MAX_FILE_SIZE = 10485760; // 10 * 1024 * 1024

/**
 * Compress an image file if it exceeds the maximum size
 * @param {string} filePath - Path to the original image file
 * @param {object} options - Compression options
 * @returns {Promise<{path: string, compressed: boolean, originalSize: number, compressedSize: number}>}
 */
async function compressImageIfNeeded(filePath, options = {}) {
    try {
        // Get file stats
        const stats = await fsPromises.stat(filePath);
        const originalSize = stats.size;
        
        console.log(`Checking file size: ${originalSize} bytes (${(originalSize / 1024 / 1024).toFixed(2)} MB)`);
        
        // If file is under the limit, no compression needed
        if (originalSize <= MAX_FILE_SIZE) {
            return {
                path: filePath,
                compressed: false,
                originalSize: originalSize,
                compressedSize: originalSize
            };
        }
        
        console.log(`File exceeds ${(MAX_FILE_SIZE / 1024 / 1024).toFixed(2)} MB limit. Compressing...`);
        
        // Read the image
        const image = await Jimp.read(filePath);
        
        // Get file extension and name
        const ext = path.extname(filePath).toLowerCase();
        const baseName = path.basename(filePath, ext);
        const tempDir = os.tmpdir();
        
        // Try progressive quality reduction
        let quality = 90;
        let compressedPath = null;
        let compressedSize = originalSize;
        
        while (quality >= 50 && compressedSize > MAX_FILE_SIZE) {
            // Generate temp file path
            compressedPath = path.join(tempDir, `${baseName}_compressed_${quality}${ext}`);
            
            // Apply compression based on format
            if (ext === '.jpg' || ext === '.jpeg') {
                await image.quality(quality).writeAsync(compressedPath);
            } else if (ext === '.png') {
                // For PNG, we can't reduce quality the same way, so we'll convert to JPEG if needed
                if (quality < 90) {
                    compressedPath = path.join(tempDir, `${baseName}_compressed_${quality}.jpg`);
                    await image.quality(quality).writeAsync(compressedPath);
                } else {
                    // Try PNG compression
                    await image.deflateLevel(9).writeAsync(compressedPath);
                }
            } else {
                // For other formats, convert to JPEG
                compressedPath = path.join(tempDir, `${baseName}_compressed_${quality}.jpg`);
                await image.quality(quality).writeAsync(compressedPath);
            }
            
            // Check compressed file size
            const compressedStats = await fsPromises.stat(compressedPath);
            compressedSize = compressedStats.size;
            
            console.log(`Quality ${quality}%: ${(compressedSize / 1024 / 1024).toFixed(2)} MB`);
            
            // If still too large, reduce quality
            if (compressedSize > MAX_FILE_SIZE && quality > 50) {
                // Delete the temp file and try again
                await fsPromises.unlink(compressedPath);
                quality -= 10;
            } else {
                break;
            }
        }
        
        // If still too large after maximum compression, resize the image
        if (compressedSize > MAX_FILE_SIZE) {
            console.log('Maximum compression reached. Resizing image...');
            
            // Calculate resize factor
            const resizeFactor = Math.sqrt(MAX_FILE_SIZE / compressedSize) * 0.9; // 90% of calculated size for safety
            const newWidth = Math.floor(image.bitmap.width * resizeFactor);
            const newHeight = Math.floor(image.bitmap.height * resizeFactor);
            
            console.log(`Resizing from ${image.bitmap.width}x${image.bitmap.height} to ${newWidth}x${newHeight}`);
            
            // Delete previous compressed file
            if (compressedPath) {
                await fsPromises.unlink(compressedPath);
            }
            
            // Resize and save
            compressedPath = path.join(tempDir, `${baseName}_compressed_resized.jpg`);
            await image
                .resize(newWidth, newHeight)
                .quality(quality)
                .writeAsync(compressedPath);
            
            const resizedStats = await fsPromises.stat(compressedPath);
            compressedSize = resizedStats.size;
            
            console.log(`Resized image: ${(compressedSize / 1024 / 1024).toFixed(2)} MB`);
        }
        
        return {
            path: compressedPath,
            compressed: true,
            originalSize: originalSize,
            compressedSize: compressedSize,
            quality: quality,
            compressionRatio: ((1 - compressedSize / originalSize) * 100).toFixed(1)
        };
        
    } catch (error) {
        console.error('Error compressing image:', error);
        throw error;
    }
}

/**
 * Clean up temporary compressed files
 * @param {string} compressedPath - Path to the compressed file
 */
async function cleanupCompressedFile(compressedPath) {
    try {
        if (compressedPath && compressedPath.includes(os.tmpdir())) {
            await fsPromises.unlink(compressedPath);
            console.log('Cleaned up temporary compressed file');
        }
    } catch (error) {
        console.warn('Failed to cleanup compressed file:', error.message);
    }
}

// Make functions globally available for browser environment
if (typeof window !== 'undefined') {
    window.compressImageIfNeeded = compressImageIfNeeded;
    window.cleanupCompressedFile = cleanupCompressedFile;
    window.MAX_FILE_SIZE = MAX_FILE_SIZE;
}

// Also export for Node.js environment if needed
if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        compressImageIfNeeded,
        cleanupCompressedFile,
        MAX_FILE_SIZE
    };
}