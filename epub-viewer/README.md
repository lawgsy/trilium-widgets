# Lawgsy's EPUB Viewer
## Instructions
1. Add a note of type 'Widget' and paste in the code found in `EPUB Viewer.js`.
2. Add the external `jszip.min.js` and `epub.min.js` as described below and put the IDs into the note created above
3. Add a note of type 'Custom CSS' and paste in the code found in `EPUB Viewer.css`.
4. Reload TriliumNext (Ctrl+R)


### The required JS libraries can be added by - for each required library:
1. Add a note (anywhere you like), of type JavaScript (Trillium Frontend), and give it a name (eg. `epub.min.js` and `jszip.min.js`, or whatever you think makes sense)
2. Open the note, paste the library into it (you can literally copy and paste the contents of the `.min.js` files of the library into the note
3. Copy the NOTE ID (click the lower right 🛈 information icon)
4. Paste NOTE ID into the correct field at the top of the widget(s) that require this specific library

I myself like to make a EPUB Widgets note (somewhere out of the way of normal notes) and putting the `epub.min.js` library, `jszip.min.js`library,`EPUB Preview`and`EPUB Viewer` under it as children.

## Requirements
*jszip.min.js* - [https://cdnjs.com/libraries/jszip](https://cdnjs.com/libraries/jszip)
*epub.min.js* - [https://cdnjs.com/libraries/epub.js](https://cdnjs.com/libraries/epub.js)

## Features

* EPUB format, properly handling pagination, font sizing, highlighting
* Buttons and hotkeys (pages, single/double page spread, justify toggle, font size)
* Search with highlighting and match selection

## Ideas

* Make search start on page(s) in view - or not?
* Line height / spacing
* Possibly more hotkeys
* Check persistence
  * Per book (page, etc)
  * Instance-wide (font-size, spacing, single/double page spread)
* Support for other file formats?
* More features?
  * Dictionary lookup?
    * Bookmarks?
      * Add more widgets?
        * ...wait…is this turning into e-reader software? This might all be out of the scope.

## Room for improvement

* Occasionally a book doesn't load on first click/open but requires re-opening? Appears to have to do with how Trilium loads things.
* Hotkeys can be finicky
  * Ctrl+F for example triggers even when book isn't focused… which is bad
  * But not if the booktab or split pane isn't the primary one… which is good

## Screenshots

![EPUB Viewer (two pages)](epub-viewer_two-page.png)

![EPUB Viewer (single page)](epub-viewer_single-page.png)
