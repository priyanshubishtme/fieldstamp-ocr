export async function runBounded<Input, Output>(
  produce: (submit: (input: Input) => Promise<void>) => Promise<void>,
  parallelism: number,
  work: (input: Input) => Promise<Output>,
  completed: (value: Output) => void,
) {
  const pending = new Set<Promise<void>>()
  const results: Output[] = []
  let failure: { error: unknown } | undefined
  try {
    await produce(async input => {
      if (pending.size >= parallelism) await Promise.race(pending)
      if (failure) throw failure.error
      const index = results.length
      results.length++
      const task = Promise.resolve().then(() => work(input)).then(value => {
        results[index] = value
        completed(value)
      }).catch(error => { failure ??= { error } }).finally(() => { pending.delete(task) })
      pending.add(task)
    })
  } finally {
    await Promise.all(pending)
  }
  if (failure) throw failure.error
  return results
}
