import React from 'react';
import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useActiveProperty, NoProperty } from '../../components/StaffGate';
import { ErrorBanner } from '../../components/common';
import { Button, Card, Screen, Txt } from '../../components/ui';
import { useAuth } from '../../auth/AuthContext';
import { useAction } from '../../hooks/useAction';
import { backupApi } from '../../lib/api';
import { todayIso } from '../../lib/format';
import { spacing } from '../../theme';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

async function exportWorkbook(propertyId: number | undefined, fileName: string) {
  const response = await backupApi.export(propertyId);
  const bytes = new Uint8Array(await response.arrayBuffer());
  // XLSX files are zip archives and start with "PK".
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new Error('The server did not return an Excel file. Please try again.');

  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([bytes], { type: XLSX_MIME }));
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
    return;
  }
  const file = new File(Paths.cache, fileName);
  if (file.exists) file.delete();
  file.create();
  file.write(bytes);
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device.');
  await Sharing.shareAsync(file.uri, { mimeType: XLSX_MIME, dialogTitle: 'Save or share backup', UTI: 'org.openxmlformats.spreadsheetml.sheet' });
}

export default function Backup() {
  const { user } = useAuth();
  const { id, property, isSuper } = useActiveProperty();
  const allowed = isSuper || user?.permissions?.canExportBackup !== false;

  const exportProperty = useAction(() => exportWorkbook(id, `staydesk-backup-property-${id}-${todayIso()}.xlsx`), { success: 'Backup ready' });
  const exportAll = useAction(() => exportWorkbook(undefined, `staydesk-backup-all-properties-${todayIso()}.xlsx`), { success: 'Backup ready' });

  if (!id && !isSuper) {
    return (
      <Screen>
        <NoProperty />
      </Screen>
    );
  }

  return (
    <Screen>
      <Card style={{ gap: spacing.md }}>
        <Txt variant="heading">Excel backup</Txt>
        <Txt variant="muted">Properties, rooms, beds, tenants, payments and expenses in one workbook. Each export is recorded in the audit log.</Txt>
        {!allowed ? <ErrorBanner message="Your account is not permitted to export backups. Contact your Super Admin." /> : null}
        <ErrorBanner message={exportProperty.error ?? exportAll.error} />
        {id ? <Button title={`Export ${property?.name ?? 'property'}`} icon="download-outline" disabled={!allowed} loading={exportProperty.loading} onPress={() => exportProperty.run()} /> : null}
        {isSuper ? <Button title="Export all properties" variant="secondary" icon="download-outline" loading={exportAll.loading} onPress={() => exportAll.run()} /> : null}
      </Card>
      <Txt variant="caption">Restoring from a backup is not available yet.</Txt>
    </Screen>
  );
}
