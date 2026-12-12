// Run the same J1 to J7 page journey against agentic-harness's real kernel.
// Watane's scripted Claude provides deterministic answers; the kernel and console are real.
process.env.CE_REAL_KERNEL = '1';
await import('./run.mjs');
