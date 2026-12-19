# Developer environment

Install Python 3.12 or later, uv, Node.js 24, npm, and just. From the repository root, install the locked dependencies.

```sh
uv --directory backend sync --locked
npm ci --prefix frontend
```

Run `just api` and `just web` in separate terminals. Open http://127.0.0.1:5173. The health endpoint checks whether the API responds.

## Verify and regenerate

```sh
just codegen
npm --prefix frontend run build
```

`just codegen` uses Flask-OpenAPI's static OpenAPI export and generates the TypeScript client from that file. After dependency installation, generation runs offline with no server or database. Commit the spec and generated client together with contract changes.

If generated client files conflict during a merge, resolve them to either side, run `just codegen`, then commit the result. If your development environment is incomplete, install the locked dependencies above before regenerating.
