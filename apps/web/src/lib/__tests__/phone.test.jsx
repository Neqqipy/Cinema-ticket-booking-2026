import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { formatNationalPhone, formatPhone, phoneRegistration, toPrefixedPhone } from '@/lib/phone';

it.each([
  [null, ''],
  ['', ''],
  ['0901234567', '901 234 567'],
  ['+84 901 234 567', '901 234 567'],
  ['+84 0789 441 629', '789 441 629'],
  ['+84 +84 789441629', '789 441 629'],
  ['0084901234567', '901 234 567'],
  ['0084 0901 234 567', '901 234 567'],
  ['0841234567', '841 234 567'],
  ['+84 841 234 567', '841 234 567'],
  ['84123456789', '841 234 56789'],
  ['+84', ''],
  ['+840', ''],
])('formatNationalPhone(%j) returns %j', (input, expected) => {
  expect(formatNationalPhone(input)).toBe(expected);
});

it.each([
  [null, ''],
  ['', ''],
  ['0901234567', '+84 901 234 567'],
  ['0084901234567', '+84 901 234 567'],
  ['0841234567', '+84 841 234 567'],
  ['84123456789', '+84 841 234 56789'],
])('toPrefixedPhone(%j) returns %j', (input, expected) => {
  expect(toPrefixedPhone(input)).toBe(expected);
});

it.each([
  [null, ''],
  ['0', '0'],
  ['0789441629', '0789 441 629'],
  ['+84', '+84'],
  ['+840', '+84 0'],
  ['+84789441629', '+84 789 441 629'],
  ['+84 0789 441 629', '+84 789 441 629'],
  ['+84 +84 789441629', '+84 789 441 629'],
  ['84789441629', '+84 789 441 629'],
  ['+84 841 234 567', '+84 841 234 567'],
  ['12345', '1234 5'],
])('formats %j as %j', (input, expected) => {
  expect(formatPhone(input)).toBe(expected);
});

it('formats while typing, pasting or autofilling and keeps the caret when editing in the middle', async () => {
  const user = userEvent.setup();
  render(<input type="tel" aria-label="phone" {...phoneRegistration({ name: 'phone', onChange: () => {} })} />);
  const input = screen.getByLabelText('phone');

  await user.type(input, '+840789441629');
  expect(input).toHaveValue('+84 789 441 629');

  await user.clear(input);
  await user.paste('+84 0789 441 629');
  expect(input).toHaveValue('+84 789 441 629');

  fireEvent.change(input, { target: { value: '0789441629' } });
  expect(input).toHaveValue('0789 441 629');

  await user.type(input, '{Backspace}', { initialSelectionStart: 3, initialSelectionEnd: 3 });
  expect(input).toHaveValue('0794 416 29');
  expect(input.selectionStart).toBe(2);
  await user.keyboard('8');
  expect(input).toHaveValue('0789 441 629');
});
