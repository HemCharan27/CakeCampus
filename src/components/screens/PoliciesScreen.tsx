import React from 'react';
import { useApp } from '../../context/AppContext';
import { CHARGE_LABEL, SUPPORT, formatPrice } from '../../config';
import { PageHead } from '../common/PageHead';

/** Also opens without an account: payment companies and new customers read it before signing up */
export const PoliciesScreen: React.FC = () => {
  const { setCurrentScreen, selectedCollege, orderCharge, customerToken } = useApp();
  const link = 'text-berry font-semibold underline underline-offset-4 wrap-anywhere';
  const contact = <>call <a className={`${link} whitespace-nowrap`} href={`tel:${SUPPORT.phone.replace(/\s/g, '')}`}>{SUPPORT.phone}</a> or email <a className={link} href={`mailto:${SUPPORT.email}`}>{SUPPORT.email}</a></>;

  const sections: [string, React.ReactNode[]][] = [
    ['Cancelling and refunds', [
      <>Cancel before <strong>6 PM the day before your pickup date</strong> and you get a <strong>full refund</strong> of everything you paid.</>,
      <>To cancel, {contact} with your order ID. Please use the phone number or email on your order.</>,
      'We send the money back to the account or card you paid from. It usually takes 5 to 7 working days to arrive.',
      'After 6 PM, contact us as soon as you can and we’ll tell you what’s possible.'
    ]],
    ['Ordering and prices', [
      'Order by 6 PM the day before you want to collect. Prices are in Indian rupees.',
      orderCharge > 0
        ? `One ${CHARGE_LABEL.toLowerCase()} of ${formatPrice(orderCharge)} is added to each order. You see the full total before you pay.`
        : 'You see the full total before you pay.',
      'Your order is confirmed once your payment reaches us.'
    ]],
    ['Collecting your order', [
      `We don’t deliver to your door. Collect your order at ${selectedCollege.pickupPoint}, ${selectedCollege.name}, between ${SUPPORT.pickupHours} on your pickup date.`,
      'Bring your order ID or roll number.'
    ]],
    ['Your privacy', [
      'We keep your name, email, phone and roll number, your orders and a record of your payments. We use them to make your order, check your payment, contact you about it and hand it over.',
      <>To see, correct or delete your details, email <a className={link} href={`mailto:${SUPPORT.email}`}>{SUPPORT.email}</a> from the address you signed up with.</>
    ]],
    ['Contact us', [<>For any question, {contact}.</>]]
  ];

  return (
    <>
      <PageHead title="Refunds and policies" onBack={() => setCurrentScreen('home')} backLabel={customerToken ? 'Back to home' : 'Back to sign in'} />
      <div className="page px-2.5! sm:px-8! pt-2! pb-40! md:pb-12!">
        <div className="grid lg:grid-cols-2 gap-4 md:gap-6 items-start">
          {sections.map(([title, lines]) => (
            <section key={title} className="panel tilt p-5 md:p-8 space-y-3">
              <h2 className="font-serif text-2xl md:text-3xl">{title}</h2>
              {lines.map((line, i) => <p key={i}>{line}</p>)}
            </section>
          ))}
        </div>
      </div>
    </>
  );
};
