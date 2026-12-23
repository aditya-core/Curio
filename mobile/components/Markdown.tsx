/**
 * Markdown — lightweight renderer for AI responses.
 *
 * Why custom instead of a library: full control of the document-style look,
 * zero compatibility risk with RN 0.88/React 19, and code blocks get our
 * signature Copy button. Supports: headings, bold/italic/strike, inline code,
 * links, bullet & numbered lists, blockquotes, fenced code blocks, tables,
 * horizontal rules. Anything unrecognized renders as plain text — never crashes.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { useState, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSettings } from '../state/SettingsContext';
import { useTheme } from '../theme/ThemeProvider';
import { useToast } from './Toast';
import { radii, spacing, typography } from '../theme/tokens';

const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }) as string;

/* ---------------- inline formatting ---------------- */

function renderInline(text: string, keyPrefix: string, color: string, accent: string, codeBg: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\*\*(.+?)\*\*|\*(.+?)\*|~~(.+?)~~|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;

  while ((m = re.exec(text)) !== null) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const key = `${keyPrefix}-i${i++}`;
    if (m[1] != null) {
      out.push(
        <Text key={key} style={{ fontWeight: '700', color }}>
          {m[1]}
        </Text>,
      );
    } else if (m[2] != null) {
      out.push(
        <Text key={key} style={{ fontStyle: 'italic', color }}>
          {m[2]}
        </Text>,
      );
    } else if (m[3] != null) {
      out.push(
        <Text key={key} style={{ textDecorationLine: 'line-through', color }}>
          {m[3]}
        </Text>,
      );
    } else if (m[4] != null) {
      out.push(
        <Text key={key} style={{ fontFamily: MONO, fontSize: 14, backgroundColor: codeBg, color }}>
          {' ' + m[4] + ' '}
        </Text>,
      );
    } else if (m[5] != null && m[6] != null) {
      out.push(
        <Text key={key} style={{ color: accent, textDecorationLine: 'underline' }} onPress={() => {}}>
          {m[5]}
        </Text>,
      );
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/* ---------------- code block ---------------- */

function CodeBlock({ code, lang }: { code: string; lang?: string }) {
  const theme = useTheme();
  const toast = useToast();
  const { hapticsEnabled } = useSettings();
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    await Clipboard.setStringAsync(code);
    if (hapticsEnabled) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setCopied(true);
    toast('Code copied');
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <View style={[styles.codeBlock, { backgroundColor: theme.colors.codeBackground, borderColor: theme.colors.border }]}>
      <View style={styles.codeHeader}>
        <Text style={[typography.micro, { color: theme.colors.textTertiary }]}>{(lang || 'code').toUpperCase()}</Text>
        <Pressable onPress={copy} hitSlop={8} style={({ pressed }) => [{ opacity: pressed ? 0.6 : 1, flexDirection: 'row', alignItems: 'center' }]}>
          <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={14} color={copied ? theme.colors.success : theme.colors.textSecondary} />
          <Text style={[typography.micro, { color: copied ? theme.colors.success : theme.colors.textSecondary, marginLeft: 4 }]}>
            {copied ? 'COPIED' : 'COPY'}
          </Text>
        </Pressable>
      </View>
      <Text selectable style={[styles.codeText, { color: theme.colors.textPrimary }]}>{code}</Text>
    </View>
  );
}

/* ---------------- block-level parser ---------------- */

function Markdown({ content }: { content: string }) {
  const theme = useTheme();
  const { colors } = theme;

  try {
    const lines = content.split('\n');
    const blocks: ReactNode[] = [];
    let i = 0;
    let key = 0;

    const flushParagraph = (collect: string[]) => {
      if (!collect.length) return;
      blocks.push(
        <Text key={`p${key++}`} style={[typography.body, styles.paragraph, { color: colors.textPrimary }]}>
          {renderInline(collect.join(' '), `p${key}`, colors.textPrimary, colors.accent, colors.codeBackground)}
        </Text>,
      );
      collect.length = 0;
    };

    while (i < lines.length) {
      const line = lines[i];

      // fenced code
      const fence = line.match(/^```(\w*)/);
      if (fence) {
        const lang = fence[1] || undefined;
        const code: string[] = [];
        i++;
        while (i < lines.length && !/^```/.test(lines[i])) code.push(lines[i++]);
        i++; // skip closing fence
        blocks.push(<CodeBlock key={`c${key++}`} code={code.join('\n')} lang={lang} />);
        continue;
      }

      // heading
      const heading = line.match(/^(#{1,4})\s+(.*)/);
      if (heading) {
        const level = heading[1].length;
        const style = level === 1 ? typography.title : level === 2 ? typography.heading : typography.bodyMedium;
        blocks.push(
          <Text key={`h${key++}`} style={[style, styles.heading, { color: colors.textPrimary }]}>
            {renderInline(heading[2], `h${key}`, colors.textPrimary, colors.accent, colors.codeBackground)}
          </Text>,
        );
        i++;
        continue;
      }

      // horizontal rule
      if (/^---+\s*$/.test(line)) {
        blocks.push(<View key={`hr${key++}`} style={[styles.hr, { backgroundColor: colors.border }]} />);
        i++;
        continue;
      }

      // blockquote
      if (/^>\s?/.test(line)) {
        const quote: string[] = [];
        while (i < lines.length && /^>\s?/.test(lines[i])) quote.push(lines[i++].replace(/^>\s?/, ''));
        blocks.push(
          <View key={`q${key++}`} style={[styles.quote, { borderLeftColor: colors.accent }]}>
            <Text style={[typography.body, { color: colors.textSecondary, fontStyle: 'italic' }]}>
              {renderInline(quote.join(' '), `q${key}`, colors.textSecondary, colors.accent, colors.codeBackground)}
            </Text>
          </View>,
        );
        continue;
      }

      // bullet list
      if (/^[-*]\s+/.test(line)) {
        const items: string[] = [];
        while (i < lines.length && /^[-*]\s+/.test(lines[i])) items.push(lines[i++].replace(/^[-*]\s+/, ''));
        blocks.push(
          <View key={`ul${key++}`} style={styles.list}>
            {items.map((it, idx) => (
              <View key={idx} style={styles.listRow}>
                <View style={[styles.bullet, { backgroundColor: colors.textTertiary }]} />
                <Text style={[typography.body, styles.listText, { color: colors.textPrimary }]}>
                  {renderInline(it, `ul${key}-${idx}`, colors.textPrimary, colors.accent, colors.codeBackground)}
                </Text>
              </View>
            ))}
          </View>,
        );
        continue;
      }

      // numbered list
      if (/^\d+[.)]\s+/.test(line)) {
        const items: string[] = [];
        while (i < lines.length && /^\d+[.)]\s+/.test(lines[i]))
          items.push(lines[i++].replace(/^\d+[.)]\s+/, ''));
        blocks.push(
          <View key={`ol${key++}`} style={styles.list}>
            {items.map((it, idx) => (
              <View key={idx} style={styles.listRow}>
                <Text style={[typography.body, styles.number, { color: colors.textTertiary }]}>{idx + 1}.</Text>
                <Text style={[typography.body, styles.listText, { color: colors.textPrimary }]}>
                  {renderInline(it, `ol${key}-${idx}`, colors.textPrimary, colors.accent, colors.codeBackground)}
                </Text>
              </View>
            ))}
          </View>,
        );
        continue;
      }

      // table  (| a | b |  +  |---|---|)
      if (/^\|(.+)\|$/.test(line.trim()) && i + 1 < lines.length && /^\|[\s:|-]+\|$/.test(lines[i + 1].trim())) {
        const parseRow = (l: string) =>
          l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
        const header = parseRow(line);
        i += 2;
        const rows: string[][] = [];
        while (i < lines.length && /^\|(.+)\|$/.test(lines[i].trim())) rows.push(parseRow(lines[i++]));
        blocks.push(
          <View key={`t${key++}`} style={[styles.table, { borderColor: colors.border }]}>
            <View style={[styles.tableRow, { backgroundColor: colors.fill }]}>
              {header.map((h, hi) => (
                <Text key={hi} style={[typography.caption, styles.tableCell, { color: colors.textPrimary, fontWeight: '700' }]}>
                  {h}
                </Text>
              ))}
            </View>
            {rows.map((row, ri) => (
              <View key={ri} style={[styles.tableRow, { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth }]}>
                {row.map((cell, ci) => (
                  <Text key={ci} style={[typography.caption, styles.tableCell, { color: colors.textSecondary }]}>
                    {cell}
                  </Text>
                ))}
              </View>
            ))}
          </View>,
        );
        continue;
      }

      // blank line
      if (line.trim() === '') {
        i++;
        continue;
      }

      // paragraph: collect consecutive plain lines
      const para: string[] = [];
      while (
        i < lines.length &&
        lines[i].trim() !== '' &&
        !/^```/.test(lines[i]) &&
        !/^(#{1,4})\s/.test(lines[i]) &&
        !/^[-*]\s+/.test(lines[i]) &&
        !/^\d+[.)]\s+/.test(lines[i]) &&
        !/^>\s?/.test(lines[i]) &&
        !/^\|(.+)\|$/.test(lines[i].trim()) &&
        !/^---+\s*$/.test(lines[i])
      ) {
        para.push(lines[i++]);
      }
      flushParagraph(para);
    }

    return <View>{blocks}</View>;
  } catch {
    // Absolute fallback — never let formatting break the answer.
    return <Text style={[typography.body, { color: theme.colors.textPrimary }]}>{content}</Text>;
  }
}

const styles = StyleSheet.create({
  paragraph: { marginTop: spacing.sm, marginBottom: spacing.xs },
  heading: { marginTop: spacing.lg, marginBottom: spacing.xs },
  hr: { height: StyleSheet.hairlineWidth, marginVertical: spacing.lg },
  quote: {
    borderLeftWidth: 3,
    paddingLeft: spacing.md,
    paddingVertical: spacing.xs,
    marginVertical: spacing.sm,
  },
  list: { marginTop: spacing.xs, marginBottom: spacing.sm },
  listRow: { flexDirection: 'row', alignItems: 'flex-start', marginTop: spacing.sm },
  bullet: { width: 5, height: 5, borderRadius: 3, marginTop: 9, marginRight: spacing.md },
  number: { width: 22, marginTop: 1, marginRight: spacing.xs },
  listText: { flex: 1 },
  codeBlock: {
    borderRadius: radii.md,
    borderWidth: StyleSheet.hairlineWidth * 2,
    marginVertical: spacing.sm,
    overflow: 'hidden',
  },
  codeHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  codeText: {
    fontFamily: MONO,
    fontSize: 13,
    lineHeight: 20,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
  },
  table: {
    borderRadius: radii.sm,
    borderWidth: StyleSheet.hairlineWidth * 2,
    marginVertical: spacing.sm,
    overflow: 'hidden',
  },
  tableRow: { flexDirection: 'row' },
  tableCell: { flex: 1, padding: spacing.sm },
});

export default Markdown;
