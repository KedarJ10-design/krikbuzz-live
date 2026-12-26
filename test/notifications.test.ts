import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { runInNewContext } from "node:vm"

test("wicket push displays the supplied score and reuses the open match", async () => {
  const handlers: Record<string, (event: unknown) => void> = {}
  const shown: string[] = []
  const actions: string[] = []
  let open = true
  const self = {
    addEventListener(name: string, handler: (event: unknown) => void) {
      handlers[name] = handler
    },
    registration: {
      async showNotification(
        title: string,
        options: { body: string; tag: string },
      ) {
        shown.push(title, options.body, options.tag)
      },
    },
    clients: {
      async matchAll() {
        return open
          ? [
              {
                url: "https://match.example.test/",
                focus: () => actions.push("focus"),
              },
            ]
          : []
      },
      openWindow: (path: string) => actions.push(path),
    },
  }
  runInNewContext(readFileSync("web/public/sw.js", "utf8"), { self, URL })
  const tasks: Promise<unknown>[] = []
  const waitUntil = (task: Promise<unknown>) => tasks.push(task)
  handlers.push({
    data: { json: () => ({ seq: 14, text: "Wicket! IND 21/1" }) },
    waitUntil,
  })
  handlers.push({ data: null, waitUntil })
  await Promise.all(tasks)
  assert.deepEqual(shown, [
    "Wicket! · Krikbuzz Live",
    "Wicket! IND 21/1",
    "wicket-14",
  ])
  const click = {
    notification: { close: () => actions.push("closed") },
    waitUntil,
  }
  handlers.notificationclick(click)
  await Promise.all(tasks)
  open = false
  handlers.notificationclick(click)
  await Promise.all(tasks)
  assert.deepEqual(actions, ["closed", "focus", "closed", "/"])
})
