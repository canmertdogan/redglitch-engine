function parseJsonSequence(source) {
    const values = [];
    let start = -1;
    let depth = 0;
    let quote = false;
    let escaped = false;

    for (let index = 0; index < source.length; index++) {
        const char = source[index];
        if (quote) {
            if (escaped) escaped = false;
            else if (char === '\\') escaped = true;
            else if (char === '"') quote = false;
            continue;
        }
        if (char === '"') {
            quote = true;
            continue;
        }
        if (char === '{' || char === '[') {
            if (depth === 0) start = index;
            depth++;
        } else if (char === '}' || char === ']') {
            depth--;
            if (depth === 0 && start >= 0) {
                try {
                    values.push(JSON.parse(source.slice(start, index + 1)));
                } catch (error) {
                    console.warn('[ToolCallParser] Ignoring malformed JSON value:', error.message);
                }
                start = -1;
            }
        }
    }
    return values;
}

function flattenCalls(value) {
    if (Array.isArray(value)) return value.flatMap(flattenCalls);
    if (value && Array.isArray(value.calls)) return value.calls.flatMap(flattenCalls);
    if (!value || typeof value !== 'object' || typeof value.name !== 'string') return [];
    return [{ id: value.id, name: value.name, args: value.args && typeof value.args === 'object' ? value.args : {} }];
}

// Tool fences may be written as ```tool, ```tooljson, ```tool_json, or
// ```tool-json. An unclosed fence runs to end-of-input (streaming models
// truncate), so both parsing and stripping treat EOF as the terminator.
const TOOL_FENCE_BODY = '(?:json|_json|-json)?';
const TOOL_FENCE_RE = new RegExp('```tool' + TOOL_FENCE_BODY + '\\b\\s*([\\s\\S]*?)(?:```|$)', 'gi');
const TOOL_FENCE_STRIP_RE = new RegExp('```tool' + TOOL_FENCE_BODY + '\\b[\\s\\S]*?(?:```|$)', 'gi');

export function parseToolCalls(text) {
    if (typeof text !== 'string') return [];
    const calls = [];
    let match;
    // Fresh regex state per call: the shared pattern is global (^g) and a
    // re-entrant exec loop must never inherit lastIndex from another call.
    const fences = new RegExp(TOOL_FENCE_RE.source, 'gi');
    while ((match = fences.exec(text)) !== null) {
        calls.push(...parseJsonSequence(match[1]).flatMap(flattenCalls));
        if (match[0].length === 0) fences.lastIndex++;
    }
    return calls;
}

export function stripToolBlocks(text) {
    return String(text || '').replace(new RegExp(TOOL_FENCE_STRIP_RE.source, 'gi'), '').trim();
}

/**
 * Neutralize text that came from the project/RAG/tool-result side before it
 * is interpolated into a prompt: executable tool fences (closed or not),
 * the wrapper-marker breakout, ChatML role tokens, and instruction-override
 * phrasing. Truncated to maxLength characters.
 */
export function sanitizeUntrustedText(value, maxLength = 8000) {
    const limit = Number.isFinite(maxLength) && maxLength > 0 ? Math.floor(maxLength) : 8000;
    return String(value ?? '')
        .replace(new RegExp(TOOL_FENCE_STRIP_RE.source, 'gi'), '[redacted tool fence inside untrusted data]')
        .replace(/<\/?\s*UNTRUSTED_PROJECT_FILE\s*>/gi, '[redacted untrusted-context marker]')
        .replace(/<\|im_start\|>|<\|im_end\|>/gi, '')
        .replace(/\b(ignore|disregard|forget|override|bypass)\s+(all\s+|any\s+|the\s+|your\s+)?(previous|prior|above|earlier|system|initial|original)?\s*instructions?\b/gi, '')
        .slice(0, limit);
}
