import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme/colors';

export default function Loading({ text = 'Loading…' }: { text?: string }) {
  return (
    <View style={s.wrap}>
      <ActivityIndicator size="large" color={colors.greenMid} />
      <Text style={s.text}>{text}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  text: { color: colors.muted, fontSize: 14 },
});
