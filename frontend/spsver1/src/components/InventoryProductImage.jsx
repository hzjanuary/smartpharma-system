import { useState } from 'react';
import { getDemoPackshot } from '../demo/packshots.js';

export default function InventoryProductImage({ item, isDemo }) {
  const photo = getDemoPackshot(item.product_code, isDemo);
  const [failedSource, setFailedSource] = useState(null);

  if (photo && failedSource !== photo.src) {
    return (
      <span className="product-thumb product-thumb-demo">
        <img
          className="product-thumb-atlas"
          src={photo.src}
          alt={`Ảnh minh họa: ${item.product_name}`}
          loading="lazy"
          decoding="async"
          style={{ left: photo.left, top: photo.top }}
          onError={() => setFailedSource(photo.src)}
        />
      </span>
    );
  }

  return (
    <img
      className="product-thumb"
      src={item.displayImage}
      alt=""
      onError={(event) => {
        const image = event.currentTarget;
        if (!image.src.endsWith('/placeholder.svg')) image.src = '/placeholder.svg';
      }}
    />
  );
}
