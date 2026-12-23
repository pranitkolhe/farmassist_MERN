import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme/colors';

export default function EmptyState({ icon = '🌱', text }: { icon?: string; text: string }) {
  return (
    <View style={s.wrap}>
      <Text style={s.icon}>{icon}</Text>
      <Text style={s.text}>{text}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { alignItems: 'center', padding: 24, gap: 8 },
  icon: { fontSize: 36 },
  text: { color: colors.muted, fontSize: 14, textAlign: 'center', lineHeight: 20 },
});
