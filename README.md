# Cloudinary Batch Uploader for Eagle

A powerful Eagle plugin that enables batch uploading of images to Cloudinary while preserving all metadata including tags, folders, annotations, and ratings.

## Features

- 🚀 **Batch Upload**: Upload multiple images at once with progress tracking
- 🏷️ **Metadata Preservation**: Maintains Eagle tags, folders, annotations, and ratings
- 📁 **Hierarchical Folder Tags**: Full folder hierarchy converted to individual tags
- 🔒 **Secure Storage**: Credentials stored securely in Eagle's configuration system
- 🚫 **Duplicate Prevention**: Automatically detects already uploaded images
- 📊 **Visual Progress**: Real-time upload progress with detailed logs
- ⚙️ **Easy Configuration**: Simple settings panel for Cloudinary credentials
- 📌 **Stay on Top**: Option to keep the plugin window above others
- 🔄 **Library Sync**: Reconcile existing Cloudinary library with Eagle items
- 🗜️ **Auto Compression**: Automatically compresses images larger than 10MB
- 🔗 **URL Management**: Updates Eagle items with Cloudinary URLs
- 📝 **Smart Renaming**: Rename Cloudinary files to match Eagle names

## Installation

1. Download the plugin as a `.zip` file
2. In Eagle, go to **Plugins → Install Plugin**
3. Select the downloaded zip file
4. The plugin will appear in your plugins list

## Configuration

### Method 1: Using config.json (Recommended)
1. Copy `config.sample.json` to `config.json`
2. Fill in your Cloudinary credentials:
   ```json
   {
     "cloudName": "your-cloud-name",
     "apiKey": "your-api-key",
     "apiSecret": "your-api-secret",
     "uploadPreset": "optional-preset-name"
   }
   ```

### Method 2: Using the Settings Panel
1. Click the **⚙️ Settings** button in the plugin
2. Enter your Cloudinary credentials
3. Click **Save Settings**

## Usage

1. Select images in Eagle that you want to upload
2. Open the plugin
3. Click **Analyze Selected** to see which images need uploading
4. Click **Start Upload** to begin the batch upload
5. Monitor progress in the upload log

## How It Works

### Upload Process
- The plugin checks each selected item for existing Cloudinary URLs in metadata
- Only uploads images that haven't been uploaded before
- Stores the Cloudinary URL in Eagle's item metadata and URL field after successful upload
- Preserves all Eagle metadata as Cloudinary context data
- Converts full Eagle folder hierarchy to individual Cloudinary tags
- Combines Eagle tags and folder names as tags, removing duplicates
- Automatically compresses images larger than 10MB before upload

### Library Sync
- Matches Eagle items with existing Cloudinary assets by filename
- Offers three matching strategies: Smart, Strict, and Fuzzy
- Can rename Cloudinary files to match Eagle names
- Updates tags to sync with Eagle's organization
- Shows confidence scores for each match

### Folder Hierarchy
- Each level in Eagle's folder structure becomes a separate tag
- Example: "Unsold Antarctica Assets > Suites > Owners Penthouse Suite" creates 3 tags
- Preserves spaces and colons in tag names
- Uses Cloudinary's folder system for file organization

## Requirements

- Eagle 3.0 or higher
- Active Cloudinary account
- Node.js dependencies (automatically installed)

## Security

- Credentials are stored locally in Eagle's secure configuration system
- `config.json` is gitignored to prevent accidental commits
- No credentials are transmitted except to Cloudinary's API

## Troubleshooting

### Config.json not loading
- Ensure `config.json` is in the plugin's root directory
- Check the browser console (F12) for error messages
- Try reloading the plugin after creating the config file

### Stay on Top not working
- This feature is experimental and may not work in all Eagle versions
- Check the console for any error messages
- The feature can be disabled if causing issues

### Upload errors
- Verify your Cloudinary credentials are correct
- Check that you have upload permissions in your Cloudinary account
- Ensure the images are accessible and not corrupted

## Debugging

To enable developer tools:
1. The plugin has `devTools: true` in manifest.json
2. Right-click in the plugin window and select "Inspect" or press F12
3. Check the Console tab for error messages and debug output

## Support

For issues or feature requests, please contact the plugin developer.