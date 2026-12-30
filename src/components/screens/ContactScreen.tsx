import React from 'react';
import { useApp } from '../../context/AppContext';
import { SUPPORT } from '../../config';
import { Mail, Phone, MapPin, Plus } from 'lucide-react';
import { PageHead } from '../common/PageHead';

export const ContactScreen: React.FC = () => {
  const { selectedCollege, setCurrentScreen } = useApp();
  const pickupPoint = selectedCollege?.pickupPoint || 'CakeCampus Point';

  const faqs = [
    ['When do I need to order?', 'By 6 PM the day before you want to collect it. After 6 PM, the earliest pickup date moves one day later.'],
    ['How do I pay?', 'By UPI, using the QR code or your UPI app at checkout. Then enter the UPI reference number (UTR) and upload a screenshot of the payment. We check both before confirming your order.'],
    ['My payment was rejected. What now?', 'Open My orders, choose the order and press Send payment details again to send the correct reference number and screenshot. If the money has already left your account, don’t pay again.'],
    ['Where and when do I collect my order?', `At ${pickupPoint}, between ${SUPPORT.pickupHours} on your pickup date. Bring your order ID or roll number.`],
    ['Can I have a name or message on the cake?', 'Yes. Add up to 45 characters at checkout.'],
    ['Which cakes are eggless?', 'Every item shows a green mark if it is eggless and a brown mark if it contains egg. You can also filter the menu.'],
    ['I have a food allergy. Is it safe for me?', 'Please call or email us about the ingredients before you order.'],
    ['How many items can I order at once?', 'Up to 3 different items in one order, in any quantity.'],
    ['Can I change or cancel an order?', 'Contact us with your order ID as early as you can, and we’ll tell you what’s possible.']
  ];

  const contact = (Icon: any, title: string, text?: string) => <>
    <Icon className="w-6 h-6 text-berry shrink-0" />
    <span className="min-w-0"><span className="block font-semibold wrap-anywhere">{title}</span><span className="block text-sm text-muted">{text}</span></span>
  </>;
  const card = 'rounded-3xl bg-blush p-5 flex items-center gap-3.5';

  return (
    <>
      <PageHead title="Help and contact" onBack={() => setCurrentScreen('home')} backLabel="Back to home" />
      <div className="page pb-40! md:pb-12! grid md:grid-cols-[20rem_1fr] gap-6 md:gap-16 items-start">
        <div className="grid gap-3">
          <a href={`tel:${SUPPORT.phone.replace(/\s/g, '')}`} className={`${card} hover:bg-cream`}>{contact(Phone, `Call ${SUPPORT.phone}`, SUPPORT.pickupHours)}</a>
          <a href={`mailto:${SUPPORT.email}`} className={`${card} hover:bg-cream`}>{contact(Mail, SUPPORT.email, 'For questions and larger orders')}</a>
          <p className={card}>{contact(MapPin, pickupPoint, selectedCollege?.name)}</p>
        </div>

        <section>
          <h2 className="font-serif text-3xl mb-2">Common questions</h2>
          {faqs.map(([q, a]) => (
            <details key={q} className="group border-b border-line">
              <summary className="flex items-center justify-between gap-4 min-h-16 py-3 font-semibold list-none [&::-webkit-details-marker]:hidden">
                {q}<Plus className="w-5 h-5 shrink-0 text-berry group-open:rotate-45 transition-transform" />
              </summary>
              <p className="pb-4 pr-9 text-muted">{a}</p>
            </details>
          ))}
        </section>
      </div>
    </>
  );
};
