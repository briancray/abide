import type { BridgeConfig } from '@abide/abide/server'

// 44.16 — the options a site may set: each only shapes the answer, and reaches nothing of this machine.
// Keyed by `BridgeConfig`'s own keys, so a key added on abide's side is a compile error here until it
// is decided whether a site may set it.
const SITE_OPTIONS = {
    systemPrompt: true,
    appendSystemPrompt: true,
    effort: true,
    tools: true,
    claudeCode: {
        model: true,
        fallbackModel: true,
        maxBudgetUsd: true,
        betas: true,
        disallowedTools: true,
    },
    codex: { model: true },
    antigravity: { model: true },
} satisfies {
    [Key in keyof Required<BridgeConfig>]: NonNullable<
        BridgeConfig[Key]
    > extends readonly unknown[] | string
        ? true
        : Record<keyof NonNullable<BridgeConfig[Key]>, true>
}

/** Throws where `config` sets an option a site may not, for whichever agent it names it. 44.16. */
export function checkSiteConfig(config: BridgeConfig): void {
    checkOptions(config, SITE_OPTIONS, '')
}

function checkOptions(
    given: Record<string, unknown>,
    allowed: Record<string, unknown>,
    under: string,
): void {
    for (const [option, value] of Object.entries(given)) {
        if (value === undefined) continue
        const permitted = Object.hasOwn(allowed, option)
            ? allowed[option]
            : undefined
        if (permitted === undefined)
            throw new Error(
                `This bridge takes no \`${under}${option}\` from a site (44.16): what reaches the visitor's machine is theirs to pass to abide-bridge.`,
            )
        if (permitted !== true)
            checkOptions(
                value as Record<string, unknown>,
                permitted as Record<string, unknown>,
                `${option}.`,
            )
    }
}
