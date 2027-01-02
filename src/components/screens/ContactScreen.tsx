import React from 'react';
import { useApp } from '../../context/AppContext';
import { CHARGE_LABEL, MAX_QTY, SUPPORT, formatPrice } from '../../config';
import { Mail, Phone, MapPin, Plus } from 'lucide-react';
import { PageHead } from '../common/PageHead';

export const ContactScreen: React.FC = () => {
  const { selectedCollege, setCurrentScreen, orderCharge } = useApp();
  const pickupPoint = selectedCollege.pickupPoint;

  const faqs = [
    ['When do I need to order?', 'By 6 PM the day before you want to collect it. After 6 PM, the earliest pickup date moves one day later.'],
    ['How do I pay?', 'Online, when you place your order. Use any UPI app, a card or net banking. Razorpay handles the payment, and your order is confirmed as soon as it reaches us.'],
    ...(orderCharge > 0 ? [['Is there any other charge?', `Yes, one ${CHARGE_LABEL.toLowerCase()} of ${formatPrice(orderCharge)} for the whole order, however many cakes you order. You see it in your cart before you pay.`]] : []),
    ['I paid, but my order isn’t confirmed. What now?', 'Don’t pay again. Open My orders, choose the order and press the payment button: we then check with Razorpay once more. If it still isn’t confirmed, call us with your order ID.'],
    ['Where and when do I collect my order?', `At ${pickupPoint}, between ${SUPPORT.pickupHours} on your pickup date. Bring your order ID or roll number.`],
    ['Can I have a name or message on the cake?', 'Yes. Add up to 45 characters at checkout.'],
    ['Which cakes are eggless?', 'Every item shows a green mark if it is eggless and a brown mark if it contains egg. You can also filter the menu.'],
    ['I have a food allergy. Is it safe for me?', 'Please call or email us about the ingredients before you order.'],
    ['How many items can I order at once?', `Up to 3 different items in one order, and up to ${MAX_QTY} of each.`],
    ['Can I change or cancel an order?', 'Yes. Contact us with your order ID before 6 PM the day before pickup to cancel for a full refund. After that, contact us and we’ll tell you what’s possible.']
  ];

  const contact = (Icon: any, title: string, text?: string) => <>
    <Icon className="w-6 h-6 text-berry shrink-0" />
    <span className="min-w-0"><span className="block font-semibold wrap-anywhere">{title}</span><span className="block text-sm text-muted">{text}</span></span>
  </>;
  const card = 'panel tilt p-5 flex items-center gap-3.5';

  return (
    <>
      <PageHead title="Help and contact" onBack={() => setCurrentScreen('home')} backLabel="Back to home" />
      <div className="page px-2.5! sm:px-8! pt-2! pb-40! md:pb-12! grid md:grid-cols-[22rem_1fr] gap-4 md:gap-8 items-start">
        <div className="grid gap-3">
          <a href={`tel:${SUPPORT.phone.replace(/\s/g, '')}`} className={card}>{contact(Phone, `Call ${SUPPORT.phone}`, SUPPORT.pickupHours)}</a>
          <a href={`mailto:${SUPPORT.email}`} className={card}>{contact(Mail, SUPPORT.email, 'For questions and larger orders')}</a>
          <p className={card}>{contact(MapPin, pickupPoint, selectedCollege.name)}</p>
        </div>

        <section className="panel p-5 md:p-9">
          <h2 className="font-serif text-3xl mb-2">Common questions</h2>
          {faqs.map(([q, a]) => (
            <details key={q} className="group border-b border-line">
              <summary className="flex items-center justify-between gap-4 min-h-16 py-3 font-semibold list-none [&::-webkit-details-marker]:hidden">
                {q}<Plus className="w-5 h-5 shrink-0 text-berry group-open:rotate-45 transition-transform" />
              </summary>
              <p className="pb-4 pr-9 text-muted">{a}</p>
            </details>
          ))}
          <button onClick={() => setCurrentScreen('policies')} className="btn-line mt-8">Refunds, privacy and policies</button>
        </section>
      </div>
    </>
  );
};
