# Host runner boundary

`runner.host.runner.DockerRunner` is the only host-side launcher in this
prototype. It accepts an allowlisted task/revision, one JSON input, a bounded
student source string, and owner/lease identifiers. The request has no image,
volume, command, environment, or Docker option fields; those are fixed in
code.

Each case runs in the host-configured image (`k12-codelab-runner:0.1.0` by
default). The Dockerfile pins the base image digest; the launcher checks that
the configured image exists, but does not enforce the recorded output digest
in `runner/image.lock`. Container restrictions include:

- `--network none`, non-root UID 65532, read-only root, `cap-drop=ALL`, and
  `no-new-privileges`;
- bounded CPU, memory, PIDs, `/tmp` tmpfs, and host-side wall-clock timeout;
- bind mounts for only the current request and student source, both read-only;
- only the explicitly supplied container environment variables; the Docker
  CLI itself inherits the host process environment;
- selectors-based streaming stdout/stderr reads, terminating on the byte
  limit instead of collecting an unbounded pipe.

The host launcher never evaluates student code itself. If Docker or the fixed
image is unavailable it raises `RunnerUnavailable`; there is no Python,
subprocess, or shell fallback. Cleanup filters by the exact project and owner
labels and removes only stopped containers whose lease has expired. It never
uses `docker prune`, a prefix kill, or a host-wide scan.

This is a constrained local competition runner. FastAPI reaches it through
the authenticated loopback control service in `server.py`; it does not own
Docker access. Current startup and live-test commands, score boundaries and
runtime status checks are in [the runner guide](../../docs/operations/RUNNER_T24.md).
Historical role/task numbers do not define a current approval workflow.
