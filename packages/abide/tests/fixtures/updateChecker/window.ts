// The update check (`updateChecker`) on a window nobody sees, driven from a worker on this same file
// that wakes the main thread for each step. Prints what each step found.
import { FFIType } from 'bun:ffi'

import {
    created,
    definedClass,
    flagOf,
    type Id,
    nsString,
    objcClass,
    selector,
    send,
    sendFlag,
    sendNumber,
    sendPair,
    sendTyped,
    stringOf,
} from '#server/appKit.ts'
import { openWakePort, sleepInAppKit } from '#server/appKitLoop.ts'
import { ask } from '#server/ask.ts'
import { checkingSheet } from '#server/checkingSheet.ts'
import type { Checked } from '#server/NativeUpdater.ts'
import { updateChecker } from '#server/updateChecker.ts'
import { wakeWindow } from '#server/wakeWindow.ts'

// A sheet opens and closes over about 300 ms each.
const STEP_MILLISECONDS = 800

if (Bun.isMainThread) {
    const application = send(objcClass('NSApplication'), 'sharedApplication')
    // NSApplicationActivationPolicyProhibited: no Dock icon and no menu bar.
    sendNumber(application, 'setActivationPolicy:', 2)
    let quitsAsked = 0
    const delegate = send(
        definedClass('UpdateCheckerDelegate', {
            'applicationShouldTerminate:': {
                types: 'Q@:@',
                args: [FFIType.ptr],
                returns: FFIType.u64,
                run: () => {
                    quitsAsked += 1
                    return 0
                },
            },
        }),
        'new',
    )
    send(application, 'setDelegate:', delegate)
    send(application, 'finishLaunching')
    const window = created('NSPanel')
    sendPair(window, 'setContentSize:', 600, 400)
    sendNumber(window, 'setAlphaValue:', 0, FFIType.f64)
    sendPair(window, 'setFrameOrigin:', -5000, -5000)
    sendFlag(window, 'setReleasedWhenClosed:', false)
    send(window, 'orderFront:', null)
    // A sheet is a window of its own, which fades in to ITS alpha whatever its parent's is, and AppKit
    // moves one that is off the screen back onto it. Told before the sheet is shown, so it never is.
    const hider = send(
        definedClass('SheetHider', {
            'hideWindows:': {
                types: 'v@:@',
                args: [FFIType.ptr],
                returns: FFIType.void,
                run: () => {
                    const windows = send(
                        send(application, 'windows'),
                        'objectEnumerator',
                    )
                    let each = send(windows, 'nextObject')
                    while (each !== null) {
                        sendNumber(each, 'setAlphaValue:', 0, FFIType.f64)
                        // Nor does one nobody sees take a click meant for what is under it.
                        sendFlag(each, 'setIgnoresMouseEvents:', true)
                        each = send(windows, 'nextObject')
                    }
                },
            },
        }),
        'new',
    )
    sendTyped(
        send(objcClass('NSNotificationCenter'), 'defaultCenter'),
        'addObserver:selector:name:object:',
        [FFIType.ptr, FFIType.ptr, FFIType.ptr, FFIType.ptr],
        FFIType.void,
        hider,
        selector('hideWindows:'),
        nsString('NSWindowWillBeginSheetNotification'),
        null,
    )

    const held: ((checked: Checked) => void)[] = []
    let fronts = 0
    let restarts = 0
    const pick = updateChecker(
        'Crm',
        '1.0.0',
        {
            staged: undefined,
            check: () =>
                new Promise<Checked>((answered) => {
                    held.push(answered)
                }),
        },
        {
            front: () => {
                fronts += 1
            },
            ask: (message, cancellable, answered) =>
                ask(window, nsString(message), cancellable, answered),
            showChecking: (cancelled) => checkingSheet(window, cancelled),
        },
        () => {
            restarts += 1
        },
    )
    // Every view under `view`: the texts shown, the buttons, and the progress bars.
    const seen = (
        view: Id,
        found = {
            texts: [] as string[],
            buttons: new Map<string, Id>(),
            bars: 0,
        },
    ): typeof found => {
        const isKind = (name: string): boolean =>
            flagOf(view, 'isKindOfClass:', objcClass(name))
        if (isKind('NSProgressIndicator')) found.bars += 1
        if (isKind('NSButton'))
            found.buttons.set(stringOf(send(view, 'title')), view)
        else if (isKind('NSTextField'))
            found.texts.push(stringOf(send(view, 'stringValue')))
        const children = send(send(view, 'subviews'), 'objectEnumerator')
        let child = send(children, 'nextObject')
        while (child !== null) {
            seen(child, found)
            child = send(children, 'nextObject')
        }
        return found
    }
    let mostVisible = 0
    const sheet = () => {
        const attached = send(window, 'attachedSheet')
        if (attached !== null)
            mostVisible = Math.max(
                mostVisible,
                sendTyped(attached, 'alphaValue', [], FFIType.f64) as number,
            )
        return attached === null
            ? undefined
            : seen(send(attached, 'contentView'))
    }
    const shown = (): unknown => {
        const found = sheet()
        if (found === undefined) return 'none'
        return {
            text: found.texts.find((text) => text !== ''),
            buttons: [...found.buttons.keys()].filter((name) => name !== ''),
            bars: found.bars,
        }
    }
    const click = (name: string): void =>
        void send(sheet()?.buttons.get(name) ?? null, 'performClick:', null)
    const report: Record<string, unknown> = {}
    const worker = new Worker(import.meta.path)
    const STEPS: (() => void)[] = [
        pick,
        () => {
            report.checking = shown()
            report.frontsAtOnce = fronts
            pick()
        },
        () => {
            report.pickedAgain = { reads: held.length, fronts }
            held[0]?.({ outcome: 'current' })
        },
        () => {
            report.current = shown()
            click('OK')
        },
        // Cancelled, then checked again before the cancelled read answers.
        pick,
        () => click('Cancel'),
        () => {
            report.cancelled = shown()
            pick()
        },
        () => held[1]?.({ outcome: 'current' }),
        () => {
            report.staleAnswer = shown()
            held[2]?.({
                outcome: 'staged',
                staged: {
                    version: '1.1.0',
                    required: false,
                    notes: undefined,
                    app: '/nowhere',
                },
            })
        },
        () => {
            report.staged = shown()
            click('OK')
        },
        // Cancelled, with the read answering after and nothing open.
        () => {
            report.restarts = restarts
            pick()
        },
        () => click('Cancel'),
        () =>
            held[3]?.({ outcome: 'unreachable', reason: 'it did not answer' }),
        () => {
            report.lateAnswer = shown()
        },
        // Answered before the sheet has been seen at all.
        () => {
            pick()
            held[4]?.({ outcome: 'refused', reason: 'not signed' })
        },
        () => {
            report.refused = shown()
            click('OK')
        },
        pick,
        () => {
            send(application, 'terminate:', null)
            report.quitsAsked = quitsAsked
            report.mostVisible = mostVisible
        },
    ]
    let step = 0
    worker.onmessage = () => {
        STEPS[step]?.()
        step += 1
        if (step < STEPS.length) return
        console.log(JSON.stringify(report))
        process.exit(0)
    }
    worker.postMessage(openWakePort())
    sleepInAppKit(application)
} else {
    const parent = globalThis as unknown as {
        postMessage(message: unknown): void
        onmessage: (event: MessageEvent<number>) => void
    }
    parent.onmessage = ({ data }) => {
        setInterval(() => {
            parent.postMessage('step')
            wakeWindow(data)
        }, STEP_MILLISECONDS)
    }
}
