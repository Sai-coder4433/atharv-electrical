import React from 'react';

interface ProductCardSkeletonProps {
  count?: number;
}

export const ProductCardSkeleton: React.FC<ProductCardSkeletonProps> = ({ count = 1 }) => {
  const cards = Array.from({ length: count });

  return (
    <>
      {cards.map((_, index) => (
        <div
          key={index}
          className="bg-white rounded-2xl border border-[#EAEAEA] p-3 sm:p-4 flex flex-col justify-between animate-pulse"
        >
          <div>
            {/* Brand pill placeholder */}
            <div className="flex items-center justify-between mb-2">
              <div className="h-4 w-16 bg-gray-200 rounded-md" />
              <div className="h-6 w-6 bg-gray-100 rounded-full" />
            </div>

            {/* Product image square placeholder */}
            <div className="relative w-full aspect-square bg-gray-100 rounded-xl mb-3 overflow-hidden flex items-center justify-center">
              <div className="w-12 h-12 rounded-full bg-gray-200/80" />
            </div>

            {/* Title placeholder */}
            <div className="space-y-1.5 min-h-[2.5rem]">
              <div className="h-3.5 bg-gray-200 rounded w-5/6" />
              <div className="h-3 bg-gray-100 rounded w-2/3" />
            </div>

            {/* Rating placeholder */}
            <div className="flex items-center gap-1.5 mt-2">
              <div className="h-4 w-10 bg-gray-100 rounded" />
              <div className="h-3 w-12 bg-gray-100 rounded" />
            </div>
          </div>

          {/* Price & Action Buttons placeholder */}
          <div className="mt-3 pt-2.5 border-t border-[#F8F8F7]">
            <div className="flex items-baseline gap-2 mb-2.5">
              <div className="h-5 w-20 bg-gray-200 rounded" />
              <div className="h-3.5 w-12 bg-gray-100 rounded" />
            </div>
            <div className="grid grid-cols-2 gap-1.5 sm:gap-2">
              <div className="h-8 bg-gray-100 rounded-xl" />
              <div className="h-8 bg-orange-100/70 rounded-xl" />
            </div>
          </div>
        </div>
      ))}
    </>
  );
};
