import React from 'react';

/** A photo of one of our cakes with the customer's words piped on the cream. Only a picture: the field beside it holds the words. */
export const IcedCake: React.FC<{ message: string }> = ({ message }) => (
  <div aria-hidden className="iced-cake">
    <img src="/name_cake.jpg" alt="" loading="lazy" className="w-full h-full object-cover" />
    {/* Gives flat letters the roundness, shine and shadow of chocolate icing, lit from the top left like the photo */}
    <svg className="absolute w-0 h-0"><filter id="icing" x="-10%" y="-20%" width="120%" height="150%" colorInterpolationFilters="sRGB">
      <feMorphology in="SourceAlpha" operator="dilate" radius="0.9" result="bold" />
      <feGaussianBlur in="bold" stdDeviation="0.5" result="thick" />
      <feGaussianBlur in="bold" stdDeviation="2.3" result="round" />
      <feDiffuseLighting in="round" surfaceScale="2.6" diffuseConstant="0.75" lightingColor="#5e3423" result="lamp"><feDistantLight azimuth="235" elevation="55" /></feDiffuseLighting>
      <feFlood floodColor="#2c140b" /><feComposite in2="lamp" operator="arithmetic" k1="0" k2="0.75" k3="0.7" k4="0" result="body" />
      <feSpecularLighting in="round" surfaceScale="2.4" specularConstant="0.34" specularExponent="26" lightingColor="#ffe9d6" result="shine"><feDistantLight azimuth="235" elevation="50" /></feSpecularLighting>
      <feComposite in="shine" in2="body" operator="arithmetic" k1="0" k2="1" k3="1" k4="0" />
      <feComposite in2="thick" operator="in" result="letters" />
      <feGaussianBlur in="bold" stdDeviation="2.4" /><feOffset dx="1" dy="2" />
      <feColorMatrix values="0 0 0 0 0.36  0 0 0 0 0.26  0 0 0 0 0.19  0 0 0 0.42 0" result="shadow" />
      <feMerge><feMergeNode in="shadow" /><feMergeNode in="letters" /></feMerge>
    </filter></svg>
    <p style={{ fontSize: message.length > 24 ? '7.2cqw' : message.length > 14 ? '9.6cqw' : '13cqw' }}>{message}</p>
  </div>
);
