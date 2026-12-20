#!/usr/bin/env node
// Makes the MANGA_PASSWD value for the private reader at /manga/.
//   node passwd.mjs <username>          you type the password (hidden)
//   node passwd.mjs <username> --random  makes a strong password and shows it once
// It prints one line to paste into the MANGA_PASSWD secret in DigitalOcean.
// Only the hash is printed; the password is never saved anywhere.
import { pbkdf2Sync, randomBytes } from 'node:crypto'
import readline from 'node:readline'

const user = process.argv[2]
if (!user || user.includes(':')) {
  console.error('Usage: node passwd.mjs <username> [--random]')
  process.exit(1)
}

function ask(prompt) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true })
    rl._writeToOutput = (s) => {
      if (s.startsWith(prompt)) rl.output.write(prompt)
    }
    rl.question(prompt, (answer) => {
      rl.close()
      process.stdout.write('\n')
      resolve(answer)
    })
  })
}

let password
if (process.argv.includes('--random')) {
  password = randomBytes(18).toString('base64url')
  console.log(`\nPassword for ${user} (shown once, save it in your password manager):\n\n  ${password}\n`)
} else {
  password = await ask('Password: ')
  if (password.length < 12) {
    console.error('Use at least 12 characters.')
    process.exit(1)
  }
  if ((await ask('Again: ')) !== password) {
    console.error('The two passwords do not match.')
    process.exit(1)
  }
}

const iterations = 310000
const salt = randomBytes(16)
const hash = pbkdf2Sync(password, salt, iterations, 32, 'sha256')
console.log('Paste this as the MANGA_PASSWD secret:\n')
console.log(`${user}:pbkdf2-sha256$${iterations}$${salt.toString('base64')}$${hash.toString('base64')}\n`)
