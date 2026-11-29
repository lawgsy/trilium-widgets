# Lawgsy's TriliumNext widgets
Currently available (see screenshots or individual pages for more information):
* [EPUB Preview](#epub-preview) - Render EPUB files as their covers
* [EPUB Viewer](#epub-viewer) - Internal EPUB viewer

## Instructions
Each widget lists its required libraries.

The required JS libraries can be added by - for each required library:

1. Add a note (anywhere you like), of type JavaScript (Trillium Frontend), and give it a name (eg. `epub.min.js` and `jszip.min.js`, or whatever you think makes sense)
2. Open the note, paste the library into it (you can literally copy and paste the contents of the `.min.js` files of the library into the note
3. Copy the NOTE ID (click the lower right 🛈 information icon)
4. Paste NOTE ID into the correct field at the top of the widget(s) that require that specific library

I myself like to make a EPUB Widgets note (somewhere out of the way of normal notes) and putting the `epub.min.js` library, `jszip.min.js`library,`EPUB Preview`and`EPUB Viewer` under it as children.

### Libaries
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
