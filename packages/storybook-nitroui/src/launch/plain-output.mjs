/**
 * Preloaded (`node --import`) into a detached `storybook dev`, whose output goes to a log file: strips
 * ANSI escape codes from what it writes, so the log is plain text for people and agents reading it.
 * Plain JavaScript because Node loads it before anything that could compile TypeScript.
 */
import { stripVTControlCharacters } from 'node:util'

for (const stream of [process.stdout, process.stderr]) {
  if (stream.isTTY) continue
  const write = stream.write.bind(stream)
  stream.write = (chunk, ...rest) => write(typeof chunk === 'string' ? stripVTControlCharacters(chunk) : chunk, ...rest)
}
