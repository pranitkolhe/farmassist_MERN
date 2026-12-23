import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { colors } from '../theme/colors';

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  /** Where the back arrow goes; defaults to /(tabs)/home. Pass false to hide it. */
  backTo?: string | false;
  onBack?: () => void;
  actions?: React.ReactNode;
}

export default function PageHeader({ title, subtitle, backTo = '/(tabs)/home', onBack, actions }: PageHeaderProps) {
  const router = useRouter();
  const handleBack = () => {
    if (onBack) return onBack();
    if (backTo) router.push(backTo as never);
  };
  return (
    <View style={s.wrap}>
      <View style={s.inner}>
        {(backTo || onBack) ? (
          <Pressable onPress={handleBack} style={s.back} accessibilityLabel="Go back">
            <Text style={s.backText}>←</Text>
          </Pressable>
        ) : null}
        <View style={s.text}>
          <Text style={s.title}>{title}</Text>
          {subtitle ? <Text style={s.sub}>{subtitle}</Text> : null}
        </View>
        {actions ? <View style={s.actions}>{actions}</View> : null}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { backgroundColor: colors.greenDeep, paddingTop: 12, paddingBottom: 16, paddingHorizontal: 16 },
  inner: { flexDirection: 'row', alignItems: 'center' },
  back: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginRight: 8 },
  backText: { color: '#fff', fontSize: 22, fontWeight: '700' },
  text: { flex: 1 },
  title: { color: '#fff', fontSize: 20, fontWeight: '800' },
  sub: { color: '#DCFCE7', fontSize: 13, marginTop: 2 },
  actions: { marginLeft: 8 },
});
