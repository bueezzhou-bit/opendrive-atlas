# Atlas subfunction UI guidelines

This specification describes the current local engineering workbench, not a new visual theme. Shared rules are scoped by `atlas-editor`, `atlas-library`, `atlas-dashboard` and `atlas-analysis`, using `atlas-header.css` and `atlas-controls.css`. Domain-specific dense editors and scientific replay diagrams retain their own verified layouts.

| Element | Current rule | Exceptions / validation |
| --- | --- | --- |
| Header | 62 px, brand 20 px, page heading 16 px, grouped right-side actions | Narrow header keeps the glyph, concise title and reachable actions; inspect child bounds against the real viewport |
| Standard desktop form controls | 28 px; label gap 4 px; form gap 8 px; section gap 16 px | Compact engineering rows use 26 px or their existing verified timing/trajectory density |
| Narrow-screen form fields and related actions | 30 px fields/range actions; 32 px ordinary buttons and header actions | Dense presentation follows the user preference; do not enlarge canvas tools or scientific diagnostics through a global selector |
| Text | Segoe UI / Microsoft YaHei; dense body 12 px with 1.5 leading; labels 11–12 px | Metadata 10–11 px; chart axes preserve units and their established readable density |
| Groups | Clear subheading, related fields together, one main action per subfunction | Validation/status belongs beside the affected controls; detailed evidence stays accessible through hover/focus/click |
| Actions | Mint primary, bordered secondary, red destructive; consistent focus/disabled feedback | Scene types nominal/green, dangerous/red and edge/yellow stay distinct from risk severity colors |
| Close controls | Place a 28 px red X at the right edge of the dialog, drawer or floating-panel heading. | Use an accessible close label and preserve the existing dismiss or cancel handler. |
| Dialogs | Fixed header, internally scrolling body, reachable right-aligned main action | Do not place required save/import actions below an inaccessible outer scroll area |
| Editor viewport | No forced 1000 px body on narrow screens; real-width canvas; overlay sidebar using the existing toggle | Keep map import reachable and floating panels inside viewport bounds |
| Empty state | Explain which scope has no records and provide a next action | Do not render manufactured chart data or conflate empty with zero risk |

The scenario workbench uses three panes: editing, boundary and generation. The numbered navigation, short prerequisite hint and explicit next/back actions use the same field/action hierarchy as the other pages. Applied source edits and generation results remain separate; navigation styling cannot bypass evidence or readiness gates.

The current source and step navigation stay visible while scrolling. In boundary configuration, or generation without a playable selection, the preview footer is a compact status strip; choosing a valid playable result restores the playback controls. Generation type/goal precedes collapsed execution settings. Narrow joint-analysis forms show an axis/range summary with explicit expansion. Runtime diagnostics share a header entry across all four pages; they never reload an editor automatically.

For future UI changes, inspect the affected page with representative content at 1242×676 and 390×844, including dialog footer access, keyboard focus, truncated text evidence, category scrolling and header/body bounds. For map or diagnostic changes, include real geometry/replay rather than relying on an empty canvas. See the current optimization-cycle report for tested fixtures, screenshots and validation limits.


Library cards use equal visual/information tracks at each selected card size. The asset dashboard uses two compact summary groups: 28 px total numerals, 11 px secondary counts and 10 px state notes. Chart title, toggles and 28/30 px interval selector share a row when space permits; legend and groups wrap on narrow screens. Keep summary and the complete 200 px plot in the desktop first viewport, with the inventory table continuing below. Do not return to separate full-size cards or vertical large numerals for every subcount.

## Right-side tool defaults

道路编辑、绘制与移动、导入模板、GIS、场景编辑每次从入口新打开时默认吸附右侧。仍可手动取消吸附或拖动；恢复浮动的窗口须置于其余吸附窗口上方。关闭后再次打开恢复默认吸附。已以隔离浏览器验证五个入口、标签切换、浮动与重开，以及桌面/390px边界；证据为 D:/Atlas-runtime/database-20261101/default-docking-ui.mjs 和 default-docking.png。

## Analysis guidance

Analysis hints start collapsed as a compact summary. Group repeated parameter conflicts into one actionable card, with bounded source/unit evidence, original-group selection and explicit manual steps. Distinguish statistical cautions from damaged scenarios. Exact declared unit aliases can be normalized for statistics; unknown units, source changes and different scales cannot be guessed or silently merged. Affected-row filters, restoring configured analysis bounds and changing view bins affect only the current analysis. They do not repair archived inputs or change generation targets. Keep original records and genuine evidence gaps visible.
