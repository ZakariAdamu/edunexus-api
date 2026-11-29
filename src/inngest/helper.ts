export const inngestUnreachableMessage = (error: unknown): string | null => {
    if (!(error instanceof Error) || error.message !== "fetch failed") {
        return null;
    }

    const cause = error.cause instanceof Error ? error.cause.message : "";
    const detail = cause ? ` (${cause})` : "";
    return `Could not reach the Inngest dev server${detail}. Start it with \`pnpm inngest\` in a second terminal, then call this route again.`;
}