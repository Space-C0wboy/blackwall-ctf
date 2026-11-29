# operator/

The dashboard's server and page. The full guide is the [README at the repo root](../README.md).

```bash
node server.js              # uses .env here; simulation mode if there is none
node server.js SOURCE=mock  # force the simulation (arguments beat .env)
npm test                    # normaliser tests
```

Every setting is listed, with comments, in [`.env.example`](.env.example).
