# Budget · BeepSystems

A local budget editor for visualizing money flows with Sankey diagrams. Requires Node.js 22.12 or later.

```powershell
npm.cmd ci
npm.cmd run dev
```

Open [127.0.0.1:5173](http://127.0.0.1:5173/). The editor works offline after dependencies are installed. To run the production build, use `npm.cmd run build` followed by `npm.cmd start`.

- Add flows individually in the left panel or paste lines such as `Budget [1200.50] Housing`.
- Click a node or flow in the diagram, or select it using Tab and Enter. Use the right panel to edit its note or rename a node.
- Diagrams are saved in your browser profile. Export a diagram as JSON to back it up or move it to another profile. Importing creates a separate copy.
