import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useForm } from 'react-hook-form';
import { SameAsEmergencyCheck, useSameAsEmergency } from './ResidentBits';

/** A bare form around the four fields, reporting what would be submitted. */
function Host({ initial = {}, onSubmit }) {
  const { register, handleSubmit, watch, setValue } = useForm({
    defaultValues: {
      emergencyContactName: '', emergencyContactPhone: '', guardianName: '', guardianPhone: '', ...initial,
    },
  });
  const { same, setSame } = useSameAsEmergency(watch, setValue);
  return (
    <form onSubmit={handleSubmit(onSubmit)}>
      <label htmlFor="ecn">Emergency name</label>
      <input id="ecn" {...register('emergencyContactName')} />
      <label htmlFor="ecp">Emergency phone</label>
      <input id="ecp" {...register('emergencyContactPhone')} />
      <SameAsEmergencyCheck same={same} setSame={setSame} />
      <label htmlFor="gn">Guardian name</label>
      <input id="gn" disabled={same} {...register('guardianName')} />
      <label htmlFor="gp">Guardian phone</label>
      <input id="gp" disabled={same} {...register('guardianPhone')} />
      <button type="submit">Save</button>
    </form>
  );
}

const setup = (initial) => {
  const onSubmit = jest.fn();
  render(<Host initial={initial} onSubmit={onSubmit} />);
  return { onSubmit, user: userEvent.setup() };
};

const box = () => screen.getByLabelText('Guardian is the same person as the emergency contact');
const guardianName = () => screen.getByLabelText('Guardian name');
const guardianPhone = () => screen.getByLabelText('Guardian phone');
const save = async (user) => user.click(screen.getByRole('button', { name: 'Save' }));

const submitted = (onSubmit) => onSubmit.mock.calls[0][0];

test('ticking copies the emergency contact and follows later typing', async () => {
  const { onSubmit, user } = setup();

  await user.click(box());
  await user.type(screen.getByLabelText('Emergency name'), 'Ravi Kumar');
  await user.type(screen.getByLabelText('Emergency phone'), '9876543210');

  expect(guardianName()).toHaveValue('Ravi Kumar');
  expect(guardianPhone()).toHaveValue('9876543210');
  expect(guardianName()).toBeDisabled();

  await save(user);
  expect(submitted(onSubmit)).toMatchObject({ guardianName: 'Ravi Kumar', guardianPhone: '9876543210' });
});

test('unticking keeps the copied details and hands them back for editing', async () => {
  const { onSubmit, user } = setup({ emergencyContactName: 'Ravi Kumar', emergencyContactPhone: '9876543210' });

  await user.click(box());
  await user.click(box());

  expect(guardianName()).toHaveValue('Ravi Kumar');
  expect(guardianName()).toBeEnabled();

  await user.clear(guardianName());
  await user.type(guardianName(), 'Sita Kumari');
  await save(user);

  expect(submitted(onSubmit)).toMatchObject({
    emergencyContactName: 'Ravi Kumar', guardianName: 'Sita Kumari',
  });
});

test('a resident saved with the two identical opens with the box already ticked', () => {
  setup({
    emergencyContactName: 'Ravi Kumar', emergencyContactPhone: '9876543210',
    guardianName: 'Ravi Kumar', guardianPhone: '9876543210',
  });
  expect(box()).toBeChecked();
  expect(guardianName()).toBeDisabled();
});

test('a resident with two different people opens unticked', () => {
  setup({
    emergencyContactName: 'Ravi Kumar', emergencyContactPhone: '9876543210',
    guardianName: 'Sita Kumari', guardianPhone: '9876500000',
  });
  expect(box()).not.toBeChecked();
  expect(guardianName()).toBeEnabled();
});

test('an empty form opens unticked rather than guessing from two blanks', () => {
  setup();
  expect(box()).not.toBeChecked();
});

test('unticking is not undone by the values still matching', async () => {
  const { user } = setup({
    emergencyContactName: 'Ravi Kumar', emergencyContactPhone: '9876543210',
    guardianName: 'Ravi Kumar', guardianPhone: '9876543210',
  });

  await user.click(box());
  expect(box()).not.toBeChecked();

  // Typing on either side must not re-tick it: the choice is the user's, not the values'.
  await user.type(screen.getByLabelText('Emergency name'), ' Sr');
  expect(box()).not.toBeChecked();
  expect(guardianName()).toHaveValue('Ravi Kumar');
});
