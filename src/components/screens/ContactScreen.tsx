import React from 'react';
import { useApp } from '../../context/AppContext';
import { SUPPORT } from '../../config';
import { Mail, Phone, MapPin, Plus } from 'lucide-react';

export const ContactScreen: React.FC = () => {
  const { selectedCollege } = useApp();
  const pickupPoint = selectedCollege?.pickupPoint || 'CakeCampus Point';

  const faqs = [
    ['When do I need to order?', 'By 6 PM the day before you want to collect it. After 6 PM, the earliest pickup date moves one day later.'],
    ['How do I pay?', 'By UPI, using the QR code or your UPI app at checkout. Then enter the UPI reference number (UTR) and upload a screenshot of the payment. We check both before confirming your order.'],
    ['My payment was rejected. What now?', 'Open My orders, choose the order and press Resubmit Payment to send the correct reference number and screenshot. If the money has already left your account, don’t pay again.'],
    ['Where and when do I collect my order?', `At ${pickupPoint}, between ${SUPPORT.pickupHours} on your pickup date. Bring your order ID or roll number.`],
    ['Can I have a name or message on the cake?', 'Yes. Add up to 45 characters at checkout.'],
    ['Which cakes are eggless?', 'Every item shows a green mark if it is eggless and a brown mark if it contains egg. You can also filter the menu.'],
    ['I have a food allergy. Is it safe for me?', 'Please call or email us about the ingredients before you order.'],
    ['How many items can I order at once?', 'Up to 3 different items in one order, in any quantity.'],
    ['Can I change or cancel an order?', 'Contact us with your order ID as early as you can, and we’ll tell you what’s possible.']
  ];

  return (
    <div className="page">
      <h1 className="page-title">How can we help?</h1>

      <div className="grid md:grid-cols-3 gap-5 mt-9 mb-16">
        <a href={`tel:${SUPPORT.phone.replace(/\s/g, '')}`} className="bg-berry text-white rounded-2xl p-6 hover:bg-berry-deep transition-colors">
          <Phone className="w-6 h-6 mb-8" />
          <span className="block font-serif text-2xl">{SUPPORT.phone}</span>
          <span className="block mt-1 text-white/85">Call during pickup hours, {SUPPORT.pickupHours}</span>
        </a>
        <a href={`mailto:${SUPPORT.email}`} className="bg-ink text-white rounded-2xl p-6 hover:bg-cocoa transition-colors">
          <Mail className="w-6 h-6 mb-8" />
          <span className="block font-serif text-2xl wrap-anywhere">{SUPPORT.email}</span>
          <span className="block mt-1 text-white/85">For questions and larger orders</span>
        </a>
        <div className="bg-cream rounded-2xl p-6">
          <MapPin className="w-6 h-6 mb-8" />
          <p className="font-serif text-2xl">{pickupPoint}</p>
          <p className="mt-1 text-muted">{selectedCollege?.name}</p>
        </div>
      </div>

      <h2 className="font-serif text-3xl sm:text-4xl mb-5">Common questions</h2>
      <div className="border-t border-line max-w-3xl">
        {faqs.map(([q, a]) => (
          <details key={q} className="group border-b border-line">
            <summary className="flex items-center justify-between gap-4 py-5 text-lg font-semibold list-none [&::-webkit-details-marker]:hidden">
              {q}<Plus className="w-5 h-5 shrink-0 text-berry group-open:rotate-45 transition-transform" />
            </summary>
            <p className="pb-6 pr-9 text-muted">{a}</p>
          </details>
        ))}
      </div>
    </div>
  );
};
