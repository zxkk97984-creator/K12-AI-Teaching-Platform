# Code task contracts

`code-task.schema.json` is the versioned task-definition contract. It contains
the student-visible starter, examples, public input/output shape, and public
test-group summaries. It deliberately contains no reference implementation,
hidden case input, hidden expected output, or pytest source.

`grading-result.schema.json` is the result contract emitted by the trusted
grader after a runner has returned structured observations. A student's
stdout, claimed pass count, or claimed JSON result is not an input to the
trusted score. `SYSTEM_ERROR` and `NOT_VERIFIED` carry a null score rather
than silently becoming a student zero.

The actual reference/oracle implementation stays on the trusted backend side
in `backend/app/modules/codelab/trusted.py`; `grading.py` owns the score.
The implemented runner boundary is `runner/host` plus `runner/container`,
with an authenticated loopback control service. The public schemas do not
prove that the runner is currently enabled or that a live test passed. See
[the runner guide](../../docs/operations/RUNNER_T24.md).
