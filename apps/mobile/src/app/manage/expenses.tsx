import React, { useState } from 'react';
import { View } from 'react-native';
import { ArchivedNotice, NoProperty, useActiveProperty } from '../../components/StaffGate';
import { ErrorBanner, PeriodPicker, confirmAction } from '../../components/common';
import { QueryScreen } from '../../components/QueryScreen';
import { Sheet } from '../../components/Sheet';
import { Button, Card, Chips, Fab, Field, Row, Screen, Txt } from '../../components/ui';
import { propertyKey, useExpenses } from '../../hooks/queries';
import { useAction } from '../../hooks/useAction';
import { useResetOnChange } from '../../hooks/useResetOnChange';
import { financeApi } from '../../lib/api';
import { newIdempotencyKey } from '../../lib/api/client';
import { currentPeriod, formatDate, formatMoney, isIsoDate, parseAmount, todayIso } from '../../lib/format';
import { DateField } from '../../components/DateField';
import type { Expense } from '../../lib/types';
import { spacing } from '../../theme';

const CATEGORIES = ['Electricity', 'Water', 'Maintenance', 'Salaries', 'Groceries', 'Internet', 'Rent', 'Other'];

export default function Expenses() {
  const { id, property, canWrite, permissions, isSuper } = useActiveProperty();
  const [period, setPeriod] = useState(currentPeriod());
  const [adding, setAdding] = useState(false);
  const query = useExpenses(id, period);
  const canDelete = isSuper || permissions?.canDeleteRecords !== false;
  const remove = useAction((e: Expense) => financeApi.removeExpense(e.id), { invalidate: [propertyKey(id)], success: 'Expense deleted' });

  if (!id) {
    return (
      <Screen>
        <NoProperty />
      </Screen>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <QueryScreen
        query={query}
        header={
          <View style={{ gap: spacing.md }}>
            {property?.status === 'archived' ? <ArchivedNotice /> : null}
            <PeriodPicker value={period} onChange={setPeriod} />
            <ErrorBanner message={remove.error} />
          </View>
        }
        isEmpty={(d) => d.length === 0}
        empty={{ icon: 'receipt-outline', title: 'No expenses this month', message: 'Tap + to record one.' }}
      >
        {(expenses) => (
          <View style={{ gap: spacing.md }}>
            <Card>
              <Txt variant="caption">Total this month</Txt>
              <Txt variant="title">{formatMoney(expenses.reduce((sum, e) => sum + e.amount, 0))}</Txt>
            </Card>
            {expenses.map((expense) => (
              <Card key={expense.id} style={{ gap: 4 }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Txt variant="heading">{expense.category}</Txt>
                  <Txt variant="heading">{formatMoney(expense.amount)}</Txt>
                </Row>
                <Txt variant="muted">{expense.note}</Txt>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Txt variant="caption">{formatDate(expense.date)}</Txt>
                  {canWrite && canDelete ? (
                    <Button small variant="ghost" icon="trash-outline" title="Delete" onPress={() => confirmAction('Delete expense?', `${expense.category} · ${formatMoney(expense.amount)}`, 'Delete', () => remove.run(expense), true)} />
                  ) : null}
                </Row>
              </Card>
            ))}
          </View>
        )}
      </QueryScreen>
      {canWrite ? <Fab label="Add expense" onPress={() => setAdding(true)} /> : null}
      <AddExpenseSheet propertyId={id} visible={adding} onClose={() => setAdding(false)} />
    </View>
  );
}

function AddExpenseSheet({ propertyId, visible, onClose }: { propertyId: number; visible: boolean; onClose: () => void }) {
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayIso());
  const [note, setNote] = useState('');
  const [touched, setTouched] = useState(false);
  const [key, setKey] = useState(newIdempotencyKey);

  useResetOnChange(visible, (open) => {
    if (!open) return;
    setCategory(CATEGORIES[0]);
    setAmount('');
    setDate(todayIso());
    setNote('');
    setTouched(false);
    setKey(newIdempotencyKey());
  });

  const parsed = parseAmount(amount);
  const errors = {
    amount: parsed === null ? 'Enter an amount' : null,
    date: !isIsoDate(date) ? 'Use YYYY-MM-DD' : null,
    note: !note.trim() ? 'Add a short note' : null,
  };
  const action = useAction(() => financeApi.addExpense(propertyId, { category, amount: parsed!, date, note: note.trim() }, key), {
    invalidate: [propertyKey(propertyId)],
    success: 'Expense recorded',
    onSuccess: onClose,
  });

  return (
    <Sheet visible={visible} title="Add expense" onClose={onClose}>
      <ErrorBanner message={action.error} />
      <View style={{ gap: 6 }}>
        <Txt variant="label">Category</Txt>
        <Chips options={CATEGORIES.map((c) => ({ value: c, label: c }))} value={category} onChange={setCategory} />
      </View>
      <Field label="Amount (₹)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" error={touched ? errors.amount : null} />
      <DateField label="Date" value={date} onChange={setDate} error={touched ? errors.date : null} />
      <Field label="Note" value={note} onChangeText={setNote} multiline error={touched ? errors.note : null} />
      <Button
        title="Save expense"
        loading={action.loading}
        onPress={() => {
          setTouched(true);
          if (!Object.values(errors).some(Boolean)) action.run();
        }}
      />
    </Sheet>
  );
}
