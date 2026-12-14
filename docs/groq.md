# Groq configuration

The Express service uses a single Groq client. Set GROQ_API_KEY in the server environment. The default models require no other credentials.

| Server variable | Default | Used by |
| --- | --- | --- |
| GROQ_TEXT_MODEL | openai/gpt-oss-120b | Text analysis, generators, Alta, admin tools and reports |
| GROQ_VISION_MODEL | qwen/qwen3.8-27b | Crystal Identifier when a photo is attached |

Both model variables are optional. A text replacement must support streaming, tool calls and strict JSON schemas. A vision replacement must support image data URLs and strict JSON schemas. Confirm model access on the Groq project before enabling a replacement. Restart the service after changing variables.

## Verify the change

Use Node 20 and the checked-in lockfile. Run these commands at the repository root.

```sh
npm ci
npm run test:ai
npx tsc --noEmit
npm run build
```

The tests use a loopback Groq substitute, synthetic input and a disposable SQLite database. No provider credentials are required. They verify the API contract and error handling. They cannot establish availability, quota or response quality on a live account.

In a preview deployment, check /api/alta/status for the configured model. The connected flag reports key presence only. Try both Pattern Mirror tabs with sample text, open an Alta chat, and try a crystal description and photo. Use a disposable order in an isolated preview database to check reports. Successful report generation changes order status.

## Diagnose failures

Look for the feature name in Railway service logs, for example `[mirror] error:`. The provider status and stage help distinguish model access, capacity, timeouts, JSON errors and invalid fields. If modelUnavailable is true, check the configured model ID against the Groq project. Check credentials and permissions for a provider 401 or 403, and limits for a provider 429. Avoid sharing API keys or private inputs.

Generated objects are validated against server/groq-schemas.ts. Update the corresponding page and tests when changing a response field. Sacred Stories still serves its original story if expansion is unavailable.

- [Groq models](https://console.groq.com/docs/models)
- [Groq vision](https://console.groq.com/docs/vision)
- [Groq structured output](https://console.groq.com/docs/structured-outputs)
