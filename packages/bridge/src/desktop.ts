// WHAT THE LINK HANDLER SHOWS THE VISITOR, on each desktop it installs on: the question before a pairing
// (44.42) and a notification for each line the bridge says. The question is each desktop's own —
// macOS's `NSAlert` (`macAlert.ts`), a Windows Forms dialog, zenity or kdialog on Linux — by the asking
// app's name and icon (44.90), laid out as the desktop lays its own, with Allow pressed by Return and Don't Allow by Escape. Everything shown is passed as an
// argument, a variable or a file, never written into a script, so nothing a site names is read as code.
//
// 44.64 — A QUESTION THAT CANNOT BE SHOWN IS A NO: a Linux desktop with neither `zenity` nor `kdialog`
// pairs nothing from a link.

import type { InstalledAgent } from './agent.ts'
import { AGENTS } from './AGENTS.ts'
import { APP_NAME } from './APP_NAME.ts'
import { appIn, iconIn, IDENTIFIER, NOTICE_VARIABLES } from './installed.ts'
import { macAlert } from './macAlert.ts'
import type { Notice } from './notifier.ts'
import { scratchDirectory } from './scratchDirectory.ts'

/**
 * What the visitor answered: don't pair, pair as the link asks, or — offered only where it asks for full
 * access (44.86) — pair with the site's own tools alone.
 */
export type Answer = 'deny' | 'allow' | 'siteTools'

/**
 * What the visitor is asked: by the app `title` names, with its `icon` where the site has one, a
 * headline shown bold where the desktop can, and the body under it.
 */
export type Question = {
    title: string
    headline: string
    body: string
    icon: Uint8Array | undefined
}

const DENY = 'Don’t Allow'
const ALLOW = 'Allow'
const SITE_TOOLS = 'Only Site Tools'

// A Windows Forms dialog: the icon at the left, the headline in bold over the body, and the buttons in
// `ABIDE_BRIDGE_BUTTONS` in order from the left, as Windows lays OK before Cancel, the first pressed by Enter and the last by Escape. It prints the
// index of the button pressed; closing it is the last.
const WINDOWS_DIALOG = `
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()
$form = New-Object System.Windows.Forms.Form
$form.Text = $env:ABIDE_BRIDGE_TITLE
$form.FormBorderStyle = 'FixedDialog'
$form.MaximizeBox = $false
$form.MinimizeBox = $false
$form.StartPosition = 'CenterScreen'
$form.TopMost = $true
$form.AutoSize = $true
$form.AutoSizeMode = 'GrowAndShrink'
$form.Padding = New-Object System.Windows.Forms.Padding(20)
$form.Font = New-Object System.Drawing.Font('Segoe UI', 9)
$grid = New-Object System.Windows.Forms.TableLayoutPanel
$grid.AutoSize = $true
$grid.ColumnCount = 2
$grid.RowCount = 3
$form.Controls.Add($grid)
if ($env:ABIDE_BRIDGE_ICON) {
    $image = [System.Drawing.Image]::FromFile($env:ABIDE_BRIDGE_ICON)
    $picture = New-Object System.Windows.Forms.PictureBox
    $picture.Image = $image
    $picture.SizeMode = 'Zoom'
    $picture.Width = 64
    $picture.Height = 64
    $picture.Margin = New-Object System.Windows.Forms.Padding(0, 0, 16, 0)
    $grid.Controls.Add($picture, 0, 0)
    $grid.SetRowSpan($picture, 2)
    $form.Icon = [System.Drawing.Icon]::FromHandle((New-Object System.Drawing.Bitmap($image, 32, 32)).GetHicon())
}
$headline = New-Object System.Windows.Forms.Label
$headline.Text = $env:ABIDE_BRIDGE_HEADLINE
$headline.AutoSize = $true
$headline.MaximumSize = New-Object System.Drawing.Size(420, 0)
$headline.Font = New-Object System.Drawing.Font('Segoe UI', 11, [System.Drawing.FontStyle]::Bold)
$grid.Controls.Add($headline, 1, 0)
$body = New-Object System.Windows.Forms.Label
$body.Text = $env:ABIDE_BRIDGE_BODY
$body.AutoSize = $true
$body.MaximumSize = New-Object System.Drawing.Size(420, 0)
$body.Margin = New-Object System.Windows.Forms.Padding(3, 10, 3, 0)
$grid.Controls.Add($body, 1, 1)
$row = New-Object System.Windows.Forms.FlowLayoutPanel
$row.FlowDirection = 'LeftToRight'
$row.Anchor = 'Right'
$row.AutoSize = $true
$row.Margin = New-Object System.Windows.Forms.Padding(0, 18, 0, 0)
$grid.Controls.Add($row, 1, 2)
$labels = $env:ABIDE_BRIDGE_BUTTONS -split [char]10
$script:pressed = $labels.Length - 1
for ($at = 0; $at -lt $labels.Length; $at++) {
    $button = New-Object System.Windows.Forms.Button
    $button.Text = $labels[$at]
    $button.AutoSize = $true
    $button.Tag = $at
    $button.Add_Click({ param($clicked) $script:pressed = $clicked.Tag; $form.Close() })
    $row.Controls.Add($button)
}
$form.AcceptButton = $row.Controls[0]
$form.CancelButton = $row.Controls[$row.Controls.Count - 1]
$form.Add_Shown({ $form.Activate() })
[void]$form.ShowDialog()
$script:pressed
`

// A toast by the name and icon `install` registered under the identifier (`registryCommands`), its words
// set as text nodes, so none is read as the toast's XML.
const WINDOWS_NOTICE = `
[void][Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
[void][Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom, ContentType = WindowsRuntime]
$toast = New-Object Windows.Data.Xml.Dom.XmlDocument
$toast.LoadXml('<toast><visual><binding template="ToastGeneric"/></visual></toast>')
$binding = $toast.GetElementsByTagName('binding').Item(0)
foreach ($line in $env:${NOTICE_VARIABLES.title}, $env:${NOTICE_VARIABLES.address}, $env:${NOTICE_VARIABLES.body}) {
    if (-not $line) { continue }
    $text = $toast.CreateElement('text')
    [void]$text.AppendChild($toast.CreateTextNode($line))
    [void]$binding.AppendChild($text)
}
if ($env:${NOTICE_VARIABLES.icon}) {
    $image = $toast.CreateElement('image')
    $image.SetAttribute('placement', 'appLogoOverride')
    $image.SetAttribute('src', ([Uri]$env:${NOTICE_VARIABLES.icon}).AbsoluteUri)
    [void]$binding.AppendChild($image)
}
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('${IDENTIFIER}').Show([Windows.UI.Notifications.ToastNotification]::new($toast))
`

/** Runs `command`, answering its exit code and what it printed, or `undefined` where it could not start. */
async function ran(
    command: string[],
    env?: Record<string, string>,
): Promise<{ code: number; printed: string } | undefined> {
    try {
        const child = Bun.spawn(command, {
            stdout: 'pipe',
            stderr: 'ignore',
            env: { ...Bun.env, ...env },
        })
        const printed = (await new Response(child.stdout).text()).trim()
        return { code: await child.exited, printed }
    } catch {
        return undefined
    }
}

/** Writes `icon` where a dialog can read it as a file: the file, and its removal, or `undefined`. */
async function iconFile(
    icon: Uint8Array | undefined,
): Promise<{ file: string; remove: () => Promise<void> } | undefined> {
    if (icon === undefined) return undefined
    const { directory, remove } = scratchDirectory()
    const file = `${directory}/icon.png`
    await Bun.write(file, icon)
    return { file, remove }
}

/**
 * The buttons a question is answered with: Allow first, the default Return presses, the site's own
 * tools next, and Don't Allow last, which Escape presses — each laid where the desktop lays them.
 */
export function buttonsOf(offerSiteTools: boolean): string[] {
    return offerSiteTools ? [ALLOW, SITE_TOOLS, DENY] : [ALLOW, DENY]
}

/** The answer the button at `index` of `buttonsOf(offerSiteTools)` gives; any other is a no. */
export function answerAt(index: number, offerSiteTools: boolean): Answer {
    const pressed = buttonsOf(offerSiteTools)[index]
    if (pressed === SITE_TOOLS) return 'siteTools'
    return pressed === ALLOW ? 'allow' : 'deny'
}

/**
 * The command that shows `question` with `buttons` — the default first, the one Escape presses last —
 * on a Linux desktop, by the first of `zenity` and `kdialog` it `has`, or `undefined` where it has
 * neither, with the app's icon from the file `icon` where there is one.
 */
export function linuxQuestion(
    question: Question,
    buttons: readonly string[],
    has: (tool: string) => boolean,
    icon?: string,
): string[] | undefined {
    const [first, ...others] = buttons as [string, ...string[]]
    const last = others.pop() as string
    if (has('zenity'))
        return [
            'zenity',
            '--question',
            '--title',
            question.title,
            ...(icon === undefined ? [] : ['--window-icon', icon]),
            '--text',
            // Pango markup, so all a site names is escaped.
            `<b>${Bun.escapeHTML(question.headline)}</b>\n\n${Bun.escapeHTML(question.body)}`,
            '--ok-label',
            first,
            '--cancel-label',
            last,
            ...others.flatMap((other) => ['--extra-button', other]),
        ]
    if (!has('kdialog')) return undefined
    const shown = [
        'kdialog',
        '--title',
        question.title,
        ...(icon === undefined ? [] : ['--icon', icon]),
    ]
    const said = `${question.headline}\n\n${question.body}`
    // It has three buttons at most, and past them a list, whose own Cancel is the last.
    if (others.length > 1)
        return [
            ...shown,
            '--menu',
            said,
            ...[first, ...others].flatMap((label, at) => [String(at), label]),
        ]
    const [middle] = others
    return [
        ...shown,
        middle === undefined ? '--yesno' : '--yesnocancel',
        said,
        '--yes-label',
        first,
        ...(middle === undefined
            ? ['--no-label', last]
            : ['--no-label', middle, '--cancel-label', last]),
    ]
}

/** The index of the button of `buttons` that `command`, `linuxQuestion`'s, was answered with. */
export function linuxAnswer(
    command: readonly string[],
    buttons: readonly string[],
    { code, printed }: { code: number; printed: string },
): number {
    const last = buttons.length - 1
    if (command.includes('--menu')) return code === 0 ? Number(printed) : last
    if (code === 0) return 0
    // zenity prints the extra button it closed with; kdialog's no is the middle of three.
    if (command[0] === 'zenity') {
        const pressed = buttons.indexOf(printed)
        return pressed === -1 ? last : pressed
    }
    return code === 1 ? 1 : last
}

/** Shows `question` with `buttons`, answering the index of the one pressed: closing it presses the last. */
async function pressed(
    question: Question,
    buttons: readonly string[],
): Promise<number> {
    const last = buttons.length - 1
    const platform = process.platform
    if (platform === 'darwin')
        return macAlert(
            question.headline,
            question.body,
            question.icon,
            buttons,
        )
    if (platform !== 'win32' && platform !== 'linux') return last
    const icon = await iconFile(question.icon)
    try {
        if (platform === 'win32') {
            const shown = await ran(
                [
                    'powershell.exe',
                    '-NoProfile',
                    '-NonInteractive',
                    '-Command',
                    // Closed by its corner, it is answered as its last button.
                    WINDOWS_DIALOG,
                ],
                {
                    ABIDE_BRIDGE_TITLE: question.title,
                    ABIDE_BRIDGE_HEADLINE: question.headline,
                    ABIDE_BRIDGE_BODY: question.body,
                    ABIDE_BRIDGE_ICON: icon?.file ?? '',
                    ABIDE_BRIDGE_BUTTONS: buttons.join('\n'),
                },
            )
            return shown?.code === 0 ? Number(shown.printed) : last
        }
        const command = linuxQuestion(
            question,
            buttons,
            (tool) => Bun.which(tool) !== null,
            icon?.file,
        )
        if (command === undefined) return last
        const shown = await ran(command)
        return shown === undefined ? last : linuxAnswer(command, buttons, shown)
    } finally {
        await icon?.remove()
    }
}

/**
 * Asks the visitor `question`, offering the site's own tools alone where `offerSiteTools`; closing it
 * is a no.
 */
export async function ask(
    question: Question,
    offerSiteTools: boolean,
): Promise<Answer> {
    return answerAt(
        await pressed(question, buttonsOf(offerSiteTools)),
        offerSiteTools,
    )
}

/** Asks the visitor which of `agents` the site `title` names runs, or `undefined` where they pick none. 44.130. */
export async function choose(
    { title, icon }: Pick<Question, 'title' | 'icon'>,
    agents: readonly InstalledAgent[],
): Promise<InstalledAgent | undefined> {
    const buttons = agents.map(({ name }) => AGENTS[name].label as string)
    return agents[
        await pressed(
            {
                title,
                headline: `Which agent should ${title} use?`,
                body: 'You can change it later from the page.',
                icon,
            },
            [...buttons, 'Cancel'],
        )
    ]
}

/** The command that shows `notice` on a Linux desktop, with the icon in the file `icon`. */
export function linuxNotice(
    { title, address, body }: Notice,
    icon: string,
): string[] {
    // The body is Pango markup on most desktops, so all a site names is escaped; the title is plain
    // text, and `--` keeps either from being read as an option.
    return [
        'notify-send',
        '--app-name',
        APP_NAME,
        '--icon',
        icon,
        '--',
        title,
        Bun.escapeHTML(address === undefined ? body : `${address}\n${body}`),
    ]
}

/**
 * Shows `notice` as a notification of what `install` wrote into `directory`, where this desktop has a way
 * to, with the site's icon from the file `siteIcon` where it has one — save on macOS, which shows a
 * notification with the icon of the app posting it and no other. 44.150.
 */
export async function notify(
    notice: Notice,
    directory: string,
    siteIcon: string | undefined,
): Promise<void> {
    const platform = process.platform
    if (platform === 'linux') {
        if (Bun.which('notify-send') !== null)
            await ran(linuxNotice(notice, siteIcon ?? iconIn(directory)))
        return
    }
    const said = {
        [NOTICE_VARIABLES.title]: notice.title,
        [NOTICE_VARIABLES.address]: notice.address ?? '',
        [NOTICE_VARIABLES.body]: notice.body,
        [NOTICE_VARIABLES.icon]: siteIcon ?? '',
    }
    // macOS shows a notification as the app that posts it, so the app is run once more to post this
    // one: by its executable, since Launch Services would hand it to the one already running.
    if (platform === 'darwin')
        await ran([`${appIn(directory)}/Contents/MacOS/applet`], said)
    else if (platform === 'win32')
        await ran(
            [
                'powershell.exe',
                '-NoProfile',
                '-NonInteractive',
                '-Command',
                WINDOWS_NOTICE,
            ],
            said,
        )
}
