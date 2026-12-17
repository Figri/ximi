import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Updates from 'expo-updates';
import { colors, currentFontScale, FONT_SCALES, fontSize, lh, radius, spacing, type FontScaleKey } from '../../../constants/theme';
import { loadUiSettings, saveUiSettings } from '../../../lib/uiSettings';
import { ASSIGNABLE_KEYS, FEATURE_BY_KEY, type Feature } from '../../../lib/features';
import { useLayoutStore } from '../../../lib/layoutStore';
import { AppearancePicker, CatMark, useAppearance, type Appearance } from '../../../components/shell/Appearance';
import { ProfileNotes } from '../../../components/shell/ProfileNotes';
import { clearCrashes, loadCrashes, markSessionBackground, type CrashEntry } from '../../../lib/crashLog';
import { loadNotionIds } from '../../../lib/notion/discover';



function fmtTime(iso: string) {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function formatTime(date: Date | null) {
  if (!date) return '未知';
  return date.toLocaleString('zh-CN', { hour12: false });
}

function FeatureLink({ feature }: { feature: Feature }) {
  const theme = useAppearance();
  return <Pressable testID={'profile-'+feature.key} accessibilityRole="button"
    onPress={()=>router.push(feature.otherRoute as any)}
    style={{width:'50%',minHeight:46,flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingHorizontal:14,borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:theme.line}}>
    <Text style={{fontSize:fontSize.body,color:theme.text}}>{feature.label}</Text>
    <Text style={{fontSize:17,color:theme.muted}}>›</Text>
  </Pressable>;
}

export default function OtherScreen() {
  const theme=useAppearance();
  const styles=useMemo(()=>createStyles(theme),[theme]);
  const { topKeys } = useLayoutStore();
  const [checking, setChecking] = useState(false);
  // 检查更新的结果写在按钮下面，不弹系统框；下好了多一个「现在重启」
  const [updateMsg, setUpdateMsg] = useState<string | null>(null);
  const [updateReady, setUpdateReady] = useState(false);

  const [crashes, setCrashes] = useState<CrashEntry[]>([]);
  // 字号：选了就存，重启后生效（页面样式是打开时按当时的字号生成的）
  const [fontKey, setFontKey] = useState<FontScaleKey>('standard');
  const appliedKey = FONT_SCALES.find((f) => f.scale === currentFontScale())?.key ?? 'standard';
  useEffect(() => {
    loadUiSettings().then((s) => setFontKey(s.fontScale));
  }, []);
  async function pickFont(k: FontScaleKey) {
    setFontKey(k);
    await saveUiSettings({ fontScale: k });
  }

  // 出错记录：每次回到这一页都重新读，刚出的错马上能看到
  useFocusEffect(
    useCallback(() => {
      loadCrashes().then(setCrashes);
    }, [])
  );

  async function handleCheckUpdate() {
    if (checking) return;
    setChecking(true);
    setUpdateMsg(null);
    try {
      const result = await Updates.checkForUpdateAsync();
      if (!result.isAvailable) {
        setUpdateMsg('已经是最新的了');
        return;
      }
      await Updates.fetchUpdateAsync();
      setUpdateReady(true);
      setUpdateMsg('新版本下好了，重启一下就用上');
    } catch (err) {
      setUpdateMsg(`没检查成：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setChecking(false);
    }
  }

  const bottomKeys = ASSIGNABLE_KEYS.filter((k) => !topKeys.includes(k));

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.headerRow}>
        <Pressable testID="profile-back" accessibilityRole="button" hitSlop={8}
          onPress={()=>router.canGoBack()?router.back():router.replace('/')}>
          <Text style={{fontSize:15,color:theme.accent}}>‹ 返回</Text>
        </Pressable>
        <Text style={styles.pageTitle}>我的</Text>
        <View style={{width:44,alignItems:'flex-end'}}>{theme.id==='cat'?<CatMark color={theme.accent}/>:null}</View>
      </View>
      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        <ProfileNotes/>
        <Text style={styles.sectionLabel}>外观主题</Text>
        <AppearancePicker/>
        <View style={styles.sectionDivider} />
        <Text style={styles.sectionLabel}>常用工具</Text>
        <View style={styles.grid}>
          {bottomKeys.map(k=><FeatureLink key={k} feature={FEATURE_BY_KEY[k]}/>)}
        </View>
        <View style={styles.sectionDivider} />
        <Text style={styles.sectionLabel}>数据与隐私</Text>
        <Pressable testID="open-gpt-data" style={styles.templateLinkRow} onPress={()=>router.push('/gpt-data' as any)}>
          <Text style={styles.templateLinkText}>ChatGPT 连接与聊天导入</Text>
          <Text style={styles.moreArrow}>›</Text>
        </Pressable>
        <Pressable testID="open-private-backup" style={styles.templateLinkRow} onPress={()=>router.push('/private-backup' as any)}>
          <Text style={styles.templateLinkText}>本机备份与恢复</Text>
          <Text style={styles.moreArrow}>›</Text>
        </Pressable>
        <Pressable
          style={styles.templateLinkRow}
          onPress={async () => {
            // 笔记不在 App 里记了，直接去 Notion「知识 / 笔记」；没连上那个库就打开 Notion 首页
            const ids = await loadNotionIds();
            Linking.openURL(ids.notesDb ? `https://www.notion.so/${ids.notesDb.replace(/-/g, '')}` : 'https://www.notion.so').catch(() => {});
          }}
          testID="open-notion-notes"
        >
          <Text style={styles.templateLinkText}>Notion 笔记</Text>
          <Text style={styles.moreArrow}>›</Text>
        </Pressable>

        <View style={styles.sectionDivider} />

        <Text style={styles.sectionLabel}>设置</Text>
        <View style={styles.fontRow}>
          <Text style={styles.templateLinkText}>字号</Text>
          <View style={styles.fontChips}>
            {FONT_SCALES.map((f) => (
              <Pressable key={f.key} style={[styles.fontChip, fontKey === f.key && styles.fontChipOn]} onPress={() => pickFont(f.key)} testID={`font-${f.key}`} aria-selected={fontKey === f.key}>
                <Text style={[styles.fontChipText, fontKey === f.key && styles.fontChipTextOn]}>{f.label}</Text>
              </Pressable>
            ))}
          </View>
        </View>
        {fontKey !== appliedKey ? (
          <View style={styles.fontNote}>
            <Text style={styles.updateMsg}>重启一下 App 就换成「{FONT_SCALES.find((f) => f.key === fontKey)?.label}」了（格子、日期条、底栏这些不跟着变）</Text>
            <Pressable
              style={styles.checkButton}
              onPress={() => {
                markSessionBackground();
                if (typeof window !== 'undefined' && (window as any).location?.reload && !Updates.isEnabled) (window as any).location.reload();
                else Updates.reloadAsync().catch((err) => setUpdateMsg(`没重启成：${err instanceof Error ? err.message : String(err)}，手动关掉再打开就行`));
              }}
              testID="font-restart"
            >
              <Text style={styles.checkButtonText}>现在重启</Text>
            </Pressable>
          </View>
        ) : null}
        <Pressable style={styles.templateLinkRow} onPress={() => router.push('/reminders')} testID="open-reminders">
          <Text style={styles.templateLinkText}>提醒与喝水</Text>
          <Text style={styles.moreArrow}>›</Text>
        </Pressable>
        <Pressable style={styles.templateLinkRow} onPress={() => router.push('/schedule-template')}>
          <Text style={styles.templateLinkText}>日常作息模板</Text>
          <Text style={styles.moreArrow}>›</Text>
        </Pressable>
        <Pressable style={styles.templateLinkRow} onPress={() => router.push('/ling-settings')}>
          <Text style={styles.templateLinkText}>AI 模型与聊天设置</Text>
          <Text style={styles.moreArrow}>›</Text>
        </Pressable>
        <Pressable style={styles.templateLinkRow} onPress={() => router.push('/notion-connect')}>
          <Text style={styles.templateLinkText}>Notion 连接与同步</Text>
          <Text style={styles.moreArrow}>›</Text>
        </Pressable>
        <Pressable style={styles.templateLinkRow} onPress={() => router.push('/memory')}>
          <Text style={styles.templateLinkText}>AI 本机记忆</Text>
          <Text style={styles.moreArrow}>›</Text>
        </Pressable>

        {crashes.length ? (
          <>
            <Text style={[styles.settingsSubLabel, { marginTop: spacing.lg }]}>出错记录</Text>
            <View style={styles.versionCard}>
              {crashes.slice(0, 5).map((c, i) => (
                <View key={`${c.at}-${i}`} style={styles.crashRow}>
                  <Text style={styles.crashHead}>
                    {fmtTime(c.at)} · {c.kind === 'render' ? '页面出错' : c.kind === 'fatal' ? '程序出错' : '突然退出'} · {c.route}
                  </Text>
                  <Text style={styles.crashMsg} selectable>
                    {c.message}
                  </Text>
                  {c.stack ? (
                    <Text style={styles.crashStack} selectable numberOfLines={6}>
                      {c.stack}
                    </Text>
                  ) : null}
                </View>
              ))}
              <Pressable
                style={styles.checkButton}
                onPress={async () => {
                  await clearCrashes();
                  setCrashes([]);
                }}
                testID="crash-clear"
              >
                <Text style={styles.checkButtonText}>清空记录</Text>
              </Pressable>
            </View>
          </>
        ) : null}

        <Text style={[styles.settingsSubLabel, { marginTop: spacing.lg }]}>版本信息</Text>
        <View style={styles.versionCard}>
          <View style={styles.versionRow}>
            <Text style={styles.versionKey}>更新时间</Text>
            <Text style={styles.versionValue}>{formatTime(Updates.createdAt)}</Text>
          </View>
          {Updates.isEmbeddedLaunch && (
            <Text style={styles.versionWarning}>当前版本来自安装包</Text>
          )}
          <Pressable style={styles.checkButton} onPress={handleCheckUpdate} disabled={checking} testID="check-update">
            {checking ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.checkButtonText}>检查更新</Text>}
          </Pressable>
          {updateMsg ? <Text style={styles.updateMsg}>{updateMsg}</Text> : null}
          {updateReady ? (
            <Pressable
              style={styles.checkButton}
              onPress={() => {
                // 自己点的重启不算「用着用着没了」
                markSessionBackground();
                Updates.reloadAsync().catch((err) => setUpdateMsg(`没重启成：${err instanceof Error ? err.message : String(err)}`));
              }}
              testID="update-restart"
            >
              <Text style={styles.checkButtonText}>现在重启</Text>
            </Pressable>
          ) : null}
        </View>
      </ScrollView>



    </SafeAreaView>
  );
}

function createStyles(theme: Appearance) {
  const palette = {...colors,background:theme.background,card:theme.card,textPrimary:theme.text,textSecondary:theme.muted,textMuted:theme.muted,purpleDark:theme.accent,purpleLight:theme.tint};
  return StyleSheet.create({
  container: { flex: 1, backgroundColor: palette.background },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: 10,
    paddingBottom: 12,
  },
  pageTitle: { fontFamily:theme.titleFont, fontSize: fontSize.pageTitle, fontWeight: '700', color: palette.textPrimary },
  editText: { fontSize: fontSize.body, color: palette.purpleDark, fontWeight: '600' },
  cancelText: { fontSize: fontSize.body, color: palette.textMuted },
  saveText: { fontSize: fontSize.body, color: palette.purpleDark, fontWeight: '700' },
  scrollContent: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl * 3 },
  sectionLabel: { fontSize: fontSize.secondary, color: palette.textSecondary, marginBottom: spacing.sm, fontWeight: '600' },
  settingsSubLabel: { fontSize: fontSize.secondary, color: palette.textSecondary, marginBottom: spacing.sm },
  sectionDivider: { height: 1, backgroundColor: theme.line, marginVertical: 14 },
  grid:{flexDirection:'row',flexWrap:'wrap',backgroundColor:theme.card,borderRadius:6,overflow:'hidden'},
  templateLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: palette.card,
    borderRadius: 6,
    padding: spacing.md,
    marginBottom: 4,
  },
  templateLinkText: { flexShrink:1, fontSize: fontSize.body, color: palette.textPrimary },
  moreArrow: { fontSize: fontSize.cardName, color: palette.textMuted },
  versionCard: { backgroundColor: palette.card, borderRadius: 6, padding: spacing.md, gap: spacing.sm },
  versionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  versionKey: { fontSize: fontSize.secondary, color: palette.textMuted },
  versionValue: { fontSize: fontSize.secondary, color: palette.textPrimary, fontWeight: '600' },
  versionWarning: { fontSize: fontSize.secondary, color: palette.redDark, lineHeight: lh(18) },
  checkButton: { marginTop: spacing.xs, backgroundColor: palette.purpleDark, borderRadius: radius.widget, paddingVertical: spacing.sm, alignItems: 'center' },
  crashRow: { gap: 3, paddingBottom: 12, marginBottom: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: palette.purpleLight },
  crashHead: { fontSize: fontSize.tiny, color: palette.textMuted },
  crashMsg: { fontSize: fontSize.secondary, color: palette.redDark, lineHeight: lh(16) },
  crashStack: { fontSize: 10, color: palette.textSecondary, lineHeight: 14 },
  checkButtonText: { color: '#fff', fontSize: fontSize.body, fontWeight: '600' },
  updateMsg: { fontSize: fontSize.secondary, color: palette.textSecondary, lineHeight: lh(18) },
  fontRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: palette.card,
    borderRadius: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    marginBottom: spacing.sm,
  },
  fontChips: { flexDirection: 'row', gap: 6 },
  fontChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.button, backgroundColor: palette.background },
  fontChipOn: { backgroundColor: palette.purpleDark },
  fontChipText: { fontSize: 13, color: palette.textSecondary },
  fontChipTextOn: { color: '#fff', fontWeight: '700' },
  fontNote: { backgroundColor: palette.card, borderRadius: 6, padding: spacing.md, gap: spacing.xs, marginBottom: spacing.sm },

  });
}
