# Verify Downloaded Media

After the runner finishes, inspect the `=== RESULTS ===` section.

A successful line identifies:

- model
- job name
- local file path
- seed

For every successful image, audio, or video job:

1. Confirm the file exists.
2. Confirm it has a non-zero size.
3. Use the reported local path in the project.
4. Retain the seed when reproducibility matters.

For failures, do not claim the image exists. Read `05-errors-and-validation.md`, correct the relevant problem, and rerun only the failed jobs when practical.
