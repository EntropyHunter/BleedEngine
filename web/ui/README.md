# Web host of the editor window

Files of the web host of Blood's `ui` package (`pkg/ui/web/js`), MIT licence, see `LICENSE`.
Changed: in `window.js` `openWindow` takes the exports of an instance that was made elsewhere;
`host.js` no longer starts its own surface when it is loaded.

From Blood 0.0.28. Changed for this editor: the faces in render.js and the field font in host.js use the fonts in `../desk/fonts/`.
