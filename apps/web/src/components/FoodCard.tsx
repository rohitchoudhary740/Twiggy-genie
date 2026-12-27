import { Clock, Flame, Minus, Plus, Star } from 'lucide-react';
import type { DishDto, RestaurantDto } from '../api.ts';
import { getCuisineImage, getDishImage } from '../images.ts';

export function VegIndicator({ vegType }: { vegType: DishDto['vegType'] }) {
  const color =
    vegType === 'veg' ? '#15803D' : vegType === 'egg' ? '#CA8A04' : '#B91C1C';
  const label =
    vegType === 'veg' ? 'Vegetarian' : vegType === 'egg' ? 'Contains egg' : 'Non-vegetarian';
  return (
    <span
      title={label}
      aria-label={label}
      className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border"
      style={{ borderColor: color }}
    >
      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: color }} />
    </span>
  );
}

interface FoodCardProps {
  dish: DishDto & { restaurant?: RestaurantDto };
  cuisine?: string;
  quantityInCart: number;
  disabled?: boolean;
  onAdd: () => void;
  onUpdateQty: (qty: number) => void;
  onSelect: () => void;
}

export function FoodCard({
  dish,
  cuisine,
  quantityInCart,
  disabled,
  onAdd,
  onUpdateQty,
  onSelect,
}: FoodCardProps) {
  const imgSrc = getDishImage({
    name: dish.name,
    vegType: dish.vegType,
    cuisine: cuisine ?? dish.restaurant?.cuisine,
  });

  return (
    <article className="group flex flex-col overflow-hidden rounded-[18px] border border-[#EAEAEA] bg-white shadow-card transition hover:-translate-y-0.5 hover:shadow-card-hover">
      <button
        type="button"
        onClick={onSelect}
        className="relative aspect-[4/3] w-full overflow-hidden bg-[#F4F4F0] text-left"
      >
        <img
          src={imgSrc}
          alt={dish.name}
          loading="lazy"
          className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
        />
        {dish.jainFriendly && (
          <span className="absolute left-3 top-3 rounded-full bg-white/95 px-2.5 py-0.5 text-[11px] font-semibold text-[#15803D] shadow-sm">
            Jain
          </span>
        )}
        {dish.eta && (
          <span className="absolute bottom-3 left-3 inline-flex items-center gap-1 rounded-full bg-black/70 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-sm">
            <Clock className="h-3 w-3" />
            {dish.eta.estimatedDeliveryMinutes} min
          </span>
        )}
      </button>

      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start justify-between gap-2">
          <button
            type="button"
            onClick={onSelect}
            className="line-clamp-1 text-left text-[15px] font-semibold text-[#161616] hover:text-[#C83D0B]"
          >
            {dish.name}
          </button>
          <VegIndicator vegType={dish.vegType} />
        </div>

        {dish.restaurant && (
          <p className="mt-0.5 line-clamp-1 text-xs text-[#71717A]">{dish.restaurant.name}</p>
        )}

        <div className="mt-2 flex items-center gap-3 text-xs text-[#71717A]">
          <span className="inline-flex items-center gap-1 font-medium text-[#161616]">
            <Star className="h-3.5 w-3.5 fill-[#F59E0B] text-[#F59E0B]" />
            {dish.rating.toFixed(1)}
          </span>
          {dish.spiceLevel > 0 && (
            <span className="inline-flex items-center gap-0.5" title={`Spice level ${dish.spiceLevel}/5`}>
              <Flame className="h-3.5 w-3.5 text-[#FF5C24]" />
              {dish.spiceLevel >= 4 ? 'Spicy' : dish.spiceLevel >= 2 ? 'Medium' : 'Mild'}
            </span>
          )}
        </div>

        <div className="mt-auto flex items-center justify-between pt-3.5">
          <p className="text-[15px] font-bold text-[#161616]">₹{dish.price}</p>

          {quantityInCart > 0 ? (
            <div className="inline-flex items-center rounded-xl border border-[#FF5C24] bg-[#FFF3EE]">
              <button
                type="button"
                disabled={disabled}
                aria-label={`Decrease quantity of ${dish.name}`}
                onClick={() => onUpdateQty(quantityInCart - 1)}
                className="flex h-8 w-8 items-center justify-center text-[#C83D0B] transition hover:bg-[#FFE4D9] disabled:opacity-50"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <span className="min-w-[24px] text-center text-xs font-bold text-[#C83D0B]">
                {quantityInCart}
              </span>
              <button
                type="button"
                disabled={disabled}
                aria-label={`Increase quantity of ${dish.name}`}
                onClick={() => onUpdateQty(quantityInCart + 1)}
                className="flex h-8 w-8 items-center justify-center text-[#C83D0B] transition hover:bg-[#FFE4D9] disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={disabled}
              onClick={onAdd}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-[#EAEAEA] bg-white px-3.5 text-xs font-semibold text-[#C83D0B] transition hover:border-[#FF5C24] hover:bg-[#FFF3EE] disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Add
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

interface RestaurantCardProps {
  restaurant: RestaurantDto;
  onOpen: () => void;
}

export function RestaurantCard({ restaurant, onOpen }: RestaurantCardProps) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group flex flex-col overflow-hidden rounded-[18px] border border-[#EAEAEA] bg-white text-left shadow-card transition hover:-translate-y-0.5 hover:shadow-card-hover"
    >
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#F4F4F0]">
        <img
          src={getCuisineImage(restaurant.cuisine)}
          alt={`${restaurant.name} — ${restaurant.cuisine}`}
          loading="lazy"
          className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
        />
        {!restaurant.isOpen && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/50">
            <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-[#161616]">
              Currently closed
            </span>
          </div>
        )}
        {restaurant.isOpen && restaurant.eta && (
          <span className="absolute bottom-3 left-3 inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-[#161616] shadow-sm">
            <Clock className="h-3 w-3 text-[#FF5C24]" />
            {restaurant.eta.estimatedDeliveryMinutes} min
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start justify-between gap-2">
          <h3 className="line-clamp-1 text-[15px] font-semibold text-[#161616] group-hover:text-[#C83D0B]">
            {restaurant.name}
          </h3>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#F0FDF4] px-2 py-0.5 text-xs font-semibold text-[#15803D]">
            <Star className="h-3 w-3 fill-[#15803D]" />
            {restaurant.rating.toFixed(1)}
          </span>
        </div>

        <p className="mt-1 text-xs text-[#71717A]">
          {restaurant.cuisine} • {restaurant.city}
        </p>

        <div className="mt-auto flex items-center justify-between pt-3 text-xs text-[#71717A]">
          <span>{restaurant.openHours}</span>
          {restaurant.minDishPrice !== undefined && (
            <span className="font-medium text-[#161616]">From ₹{restaurant.minDishPrice}</span>
          )}
        </div>
      </div>
    </button>
  );
}
