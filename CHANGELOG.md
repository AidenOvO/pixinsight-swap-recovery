# Changelog

## 1.0.0

- Initial release.
- Scans the PixInsight swap directory, groups `.swp` states by view and preselects the newest state of each view.
- Recovers selected states to XISF through PixInsight's own raw image reader.
- Detects `-partNNN` parallel swap slices and warns instead of producing corrupt output.
- One bilingual script: the dialog switches between Chinese and English from a drop-down labelled in both languages, and remembers the choice together with the last used directories.
