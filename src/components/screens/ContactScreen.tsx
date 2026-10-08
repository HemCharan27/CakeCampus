import React from 'react';
import { useApp } from '../../context/AppContext';
import { Mail, Phone, MapPin, Clock, MessageSquare, Info, ShieldCheck } from 'lucide-react';

export const ContactScreen: React.FC = () => {
  const { selectedCollege } = useApp();

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 pb-32 space-y-8">
      {/* Header Banner */}
      <div className="bg-gradient-to-br from-[#1A0A04] via-[#23120B] to-[#2D160D] p-8 sm:p-12 rounded-3xl border border-[#5C2D14]/25 shadow-2xl text-center space-y-4 text-amber-50 relative overflow-hidden">
        <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#5C2D14] to-[#3B1C0D] text-amber-300 border border-amber-500/30 flex items-center justify-center mx-auto shadow-lg shadow-[#5C2D14]/40 font-black relative z-10">
          <MessageSquare className="w-8 h-8" />
        </div>
        <div className="space-y-2 relative z-10">
          <h1 className="text-3xl sm:text-4xl font-black font-serif tracking-tight text-amber-100">
            Contact <span className="text-brown-gradient">CakeCampus</span>
          </h1>
          <p className="text-xs sm:text-sm text-amber-200/85 max-w-xl mx-auto leading-relaxed">
            Have a question regarding your cake pre-order, customization, or campus pickup schedule? We're here to help!
          </p>
        </div>
      </div>

      {/* Contact Information Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* On-Campus Pickup Location */}
        <div className="bg-[#FFF8EE] p-6 rounded-3xl border-2 border-[#5C2D14]/20 shadow-sm space-y-4 hover:border-[#5C2D14]/40 transition-colors">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#3B1C0D] to-[#1A0A04] text-amber-400 flex items-center justify-center border border-amber-500/40 shadow-sm shrink-0">
              <MapPin className="w-5 h-5 text-amber-400" />
            </div>
            <div>
              <h3 className="font-bold text-[#1A0A04] text-base font-serif">On-Campus Pickup Hub</h3>
              <p className="text-xs font-semibold text-[#5C2D14]">{selectedCollege?.name || 'Selected Campus'}</p>
            </div>
          </div>
          <div className="bg-[#F5EDE4] p-4 rounded-2xl border border-[#5C2D14]/20 space-y-1 text-xs">
            <p className="font-black text-[#1A0A04] text-sm">CakeCampus Point</p>
            <p className="leading-relaxed text-[#5C2D14] font-medium">
              {selectedCollege?.pickupPoint || 'Central Student Activity Center Hub (Ground Floor)'}
            </p>
          </div>
        </div>

        {/* Operating & Cutoff Hours */}
        <div className="bg-[#FFF8EE] p-6 rounded-3xl border-2 border-[#5C2D14]/20 shadow-sm space-y-4 hover:border-[#5C2D14]/40 transition-colors">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#3B1C0D] to-[#1A0A04] text-amber-400 flex items-center justify-center border border-amber-500/40 shadow-sm shrink-0">
              <Clock className="w-5 h-5 text-amber-400" />
            </div>
            <div>
              <h3 className="font-bold text-[#1A0A04] text-base font-serif">Order Cutoff &amp; Timings</h3>
              <p className="text-xs font-semibold text-[#5C2D14]">Daily Preparation Schedule</p>
            </div>
          </div>
          <div className="bg-[#F5EDE4] p-4 rounded-2xl border border-[#5C2D14]/20 space-y-1.5 text-xs">
            <p className="font-black text-[#1A0A04] text-sm flex items-center gap-1.5">
              <span>⏰ Pre-Order Cutoff:</span>
              <span className="text-[#5C2D14] font-black">6:00 PM IST</span>
            </p>
            <p className="text-[11px] leading-relaxed text-[#5C2D14] font-medium">
              Place pre-orders before 6 PM for next-day pickup. Counter open for collection <strong className="text-[#1A0A04]">11:00 AM – 6:00 PM</strong> daily.
            </p>
          </div>
        </div>

        {/* Support Email */}
        <div className="bg-[#FFF8EE] p-6 rounded-3xl border-2 border-[#5C2D14]/20 shadow-sm space-y-3 hover:border-[#5C2D14]/40 transition-colors">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#3B1C0D] to-[#1A0A04] text-amber-400 flex items-center justify-center border border-amber-500/40 shadow-sm shrink-0">
              <Mail className="w-5 h-5 text-amber-400" />
            </div>
            <div>
              <h3 className="font-bold text-[#1A0A04] text-base font-serif">Email Support</h3>
              <p className="text-xs font-mono font-bold text-[#5C2D14] bg-[#F5EDE4] px-2.5 py-0.5 rounded-lg border border-[#5C2D14]/15 mt-0.5 inline-block">
                cakecampuss@gmail.com
              </p>
            </div>
          </div>
          <p className="text-xs text-[#5C2D14] font-medium leading-relaxed">
            Send us your order inquiries or bulk celebration requests. We typically respond within 2 hours.
          </p>
        </div>

        {/* Helpline Phone */}
        <div className="bg-[#FFF8EE] p-6 rounded-3xl border-2 border-[#5C2D14]/20 shadow-sm space-y-3 hover:border-[#5C2D14]/40 transition-colors">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#3B1C0D] to-[#1A0A04] text-amber-400 flex items-center justify-center border border-amber-500/40 shadow-sm shrink-0">
              <Phone className="w-5 h-5 text-amber-400" />
            </div>
            <div>
              <h3 className="font-bold text-[#1A0A04] text-base font-serif">Campus Helpline</h3>
              <p className="text-xs font-mono font-bold text-[#5C2D14] bg-[#F5EDE4] px-2.5 py-0.5 rounded-lg border border-[#5C2D14]/15 mt-0.5 inline-block">
                +91 9010677012
              </p>
            </div>
          </div>
          <p className="text-xs text-[#5C2D14] font-medium leading-relaxed">
            Available during pickup counter hours for quick updates on your order collection status.
          </p>
        </div>
      </div>

      {/* Information Notice */}
      <div className="bg-[#F5EDE4] p-6 rounded-3xl border border-[#5C2D14]/25 text-center space-y-2">
        <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-[#5C2D14]/15 text-[#5C2D14] text-xs font-bold border border-[#5C2D14]/30">
          <Info className="w-4 h-4 text-amber-700" />
          <span>Campus Notice</span>
        </div>
        <p className="text-xs text-[#5C2D14] max-w-md mx-auto leading-relaxed font-semibold">
          Pre-orders are baked fresh overnight and delivered to CakeCampus Point for safe same-day collection.
        </p>
      </div>
    </div>
  );
};
