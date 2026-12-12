import { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Linking from 'expo-linking';
import { splitTextWithUrls, type LinkPreview } from '@funtime/shared';
import { apiClient } from '../lib/funtime';
import type { ThemePalette } from '../lib/theme';

export function LinkifiedText({
  text,
  mine,
  textColor,
  palette,
}: {
  text: string;
  mine: boolean;
  textColor: string;
  palette: ThemePalette;
}) {
  const parts = splitTextWithUrls(text);
  return (
    <Text style={[styles.bodyText, { color: textColor }]}>
      {parts.map((part, idx) =>
        part.isUrl ? (
          <Text
            key={idx}
            onPress={() => void Linking.openURL(part.text)}
            style={[
              styles.linkText,
              { color: mine ? '#d1fae5' : palette.accentText },
            ]}
          >
            {part.text}
          </Text>
        ) : (
          <Text key={idx}>{part.text}</Text>
        ),
      )}
    </Text>
  );
}

interface LinkPreviewCardProps {
  url: string;
  mine?: boolean;
  palette: ThemePalette;
  onDismiss?: () => void;
}

export function LinkPreviewCard({
  url,
  mine = false,
  palette,
  onDismiss,
}: LinkPreviewCardProps) {
  const [preview, setPreview] = useState<LinkPreview | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    setPreview(null);
    const timer = setTimeout(() => {
      apiClient
        .getLinkPreview(url)
        .then((data) => {
          if (!cancelled) setPreview(data);
        })
        .catch(() => {
          if (!cancelled) setFailed(true);
        });
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [url]);

  if (failed || !preview) return null;

  const titleColor = mine ? '#ffffff' : palette.text;
  const subColor = mine ? 'rgba(255,255,255,0.82)' : palette.textMuted;

  return (
    <Pressable
      onPress={() => void Linking.openURL(preview.url)}
      style={[
        styles.card,
        {
          backgroundColor: mine ? 'rgba(0,0,0,0.22)' : palette.bg,
          borderColor: mine ? 'rgba(255,255,255,0.16)' : palette.border,
        },
      ]}
    >
      {onDismiss && (
        <Pressable onPress={onDismiss} style={styles.dismissBtn}>
          <Ionicons name="close" size={14} color="#fff" />
        </Pressable>
      )}

      {preview.image_url ? (
        <Image source={{ uri: preview.image_url }} style={styles.image} resizeMode="cover" />
      ) : null}

      <View style={styles.metaWrap}>
        <View style={styles.domainRow}>
          <Ionicons name="globe-outline" size={12} color={subColor} />
          <Text style={[styles.domainText, { color: subColor }]} numberOfLines={1}>
            {preview.site_name || preview.domain}
          </Text>
          <Ionicons name="open-outline" size={12} color={subColor} />
        </View>
        <Text style={[styles.titleText, { color: titleColor }]} numberOfLines={2}>
          {preview.title}
        </Text>
        {preview.description ? (
          <Text style={[styles.descText, { color: subColor }]} numberOfLines={2}>
            {preview.description}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bodyText: { fontSize: 14, lineHeight: 20 },
  linkText: { textDecorationLine: 'underline' },
  card: {
    marginTop: 6,
    borderRadius: 12,
    borderWidth: 1,
    overflow: 'hidden',
  },
  dismissBtn: {
    position: 'absolute',
    top: 6,
    right: 6,
    zIndex: 10,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 12,
    padding: 4,
  },
  image: { width: '100%', height: 130 },
  metaWrap: { padding: 10, gap: 3 },
  domainRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  domainText: { fontSize: 11, fontWeight: '600', flex: 1 },
  titleText: { fontSize: 13, fontWeight: '700', lineHeight: 17 },
  descText: { fontSize: 11, lineHeight: 15 },
});
