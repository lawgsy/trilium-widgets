# Lawgsy's TriliumNext widgets
Currently available (see screenshots or individual pages for more information):
* [EPUB Preview](#epub-preview) - Render EPUB files as their covers
* [EPUB Viewer](#epub-viewer) - Internal EPUB viewer

## Instructions
See the corresponding pages. EPUB Viewer requires an additional CSS file, so follow the instructions closely.
Each widget lists its required libraries.

### List of external libaries
*jszip.min.js* - [https://cdnjs.com/libraries/jszip](https://cdnjs.com/libraries/jszip)
*epub.min.js* - [https://cdnjs.com/libraries/epub.js](https://cdnjs.com/libraries/epub.js)


## EPUB Preview
See [`/epub-preview`](epub-preview/)
Requirements: `JSZip`


## EPUB Viewer
See [`/epub-viewer`](epub-viewer/)
Requirements: `JSZip`, `epub-js`


### Room for improvement
* Occasionally a book doesn't load on first click/open but requires re-opening? Appears to have to do with how Trilium loads things.
* Hotkeys can be finicky
  * Ctrl+F for example triggers even when book isn't focused… which is bad
  * But not if the booktab or split pane isn't the primary one… which is good

### Screenshots
#### Preview
![EPUB Preview (grid)](epub-preview/epub-preview_grid-view.png)

#### Viewer
![EPUB Viewer (two pages)](epub-viewer/epub-viewer_two-page.png)
![EPUB Viewer (single page)](epub-viewer/epub-viewer_single-page.png)
