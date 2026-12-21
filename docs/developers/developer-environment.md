# Developer environment

See the [project README](../../README.md) for dependency setup and commands.

## Generated client merge conflicts

If generated client files conflict during a merge, resolve the generated files to either side, run `npm run codegen`, then commit the result. See the README for the tools and commands needed on a fresh checkout.

## Database migrations

Alembic is initialized with empty SQLAlchemy metadata. When adding the first
persistence models, import them in the Alembic environment so their tables
register on `Base.metadata`. Generate and review the first revision from
the `backend` directory.

```sh
uv run --locked --env-file .env alembic revision --autogenerate -m "Create initial tables"
```

## System test adapters

Scenarios interact through the adapters in `tests/system/surfaces.ts`. The
suite depends on the app's public behavior and can run without the application
source tree.

## Patient summaries

Add `OPENAI_API_KEY` to the ignored `backend/.env` file. For a new environment,
copy `backend/.env.example` to `backend/.env` and fill in the values. Use
`OPENAI_SUMMARY_MODEL` to override the default model, `gpt-6-luna`. Run
`npm run migrate` and restart the API to pick up the configuration.

The Responses API receives the note text and calendar dates and returns a
Markdown narrative. Set `CLINICAL_TIMEZONE` in `backend/.env` to an IANA zone
(default `America/New_York`) for summary dates, displayed note times, age and date validation.
The app takes the
patient's name, age, blood type, conditions, and allergies from the chart.
Use synthetic notes for development. Before using protected health information,
verify that the OpenAI organization has an executed BAA and meets the applicable
account and retention requirements.
[OpenAI API HIPAA eligibility](https://help.openai.com/en/articles/20001069-hipaa-eligible-products-and-functionality)
