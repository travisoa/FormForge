import { execFileSync } from 'node:child_process'

export function blender(script, args, file, { extensions = false, quiet = false } = {}) {
  const binary = process.env.BLENDER || '/Applications/Blender.app/Contents/MacOS/Blender'
  const command = [
    '-b',
    ...(extensions ? [] : ['--factory-startup']),
    '--python-exit-code',
    '1',
    ...(file ? [file] : []),
    '-P',
    script,
    '--',
    ...args,
  ]
  try {
    const log = execFileSync(binary, command, { stdio: quiet ? 'pipe' : 'inherit', encoding: 'utf8' })
    if (quiet) {
      for (const line of log.split('\n')) {
        if (/^(OK |3D Print Toolbox |.*\.glb (width|height|depth)Mm:)/.test(line)) console.log('  ' + line)
      }
    }
  } catch (error) {
    if (!quiet) throw error
    // Python 可以只打印异常类型，也可能把 traceback 和 Blender 日志写到不同的流。
    const message = [error.stdout, error.stderr].filter(Boolean).map(output => {
      const start = output.indexOf('Traceback (most recent call last):')
      return (start >= 0 ? output.slice(start) : output.trim().split('\n').slice(-30).join('\n')).trim()
    }).join('\n')
    throw new Error([script, message || error.message].join('\n'), { cause: error })
  }
}
