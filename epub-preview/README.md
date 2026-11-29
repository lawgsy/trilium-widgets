# Lawgsy's EPUB Preview
## Instructions
1. Add a note of type 'Widget' and paste in the code found in `EPUB Preview.js`.
2. Add the external `jszip.min.js` as described below and put the IDs into the note created above
3. Reload TriliumNext (Ctrl+R)

### The required JS library can be added by:
1. Add a note (anywhere you like), of type JavaScript (Trillium Frontend), and give it a name (eg. `jszip.min.js`, or whatever you think makes sense)
2. Open the note, paste the library into it (you can literally copy and paste the contents of the `.min.js` files of the library into the note
3. Copy the NOTE ID (click the lower right 🛈 information icon)
4. Paste NOTE ID into the correct field at the top of the widget(s) that require this specific library

I myself like to make a EPUB Widgets note (somewhere out of the way of normal notes) and putting the `epub.min.js` library, `jszip.min.js`library,`EPUB Preview`and`EPUB Viewer` under it as children.

## Requirements
*jszip.min.js* - [https://cdnjs.com/libraries/jszip](https://cdnjs.com/libraries/jszip)


## Features
- A text note, Grid collection or Dashboard collection will show the covers of child EPUB files
- You can basically drag the epub into the note and it should appear just fine
- Also works with clones
- Caches covers (up to 150 or so?), but will of course have to be cached on every device/instance/viewer


## Room for improvement
* Does not work too well (or at all) on other views
* Can be slow (will go through each epub, but I believe Trilium does that anyway for such notes)
* May fail on large files
* There's a "refresh" (cannot be fixed it seems, it's the way Trilium loads things) - Even when a cover is loaded it may briefly disappear and re-appear
* I have not tested unusually sized covers or EPUBs without any, etc.


## Screenshot:
![EPUB Preview (grid)](epub-preview_grid-view.png)
