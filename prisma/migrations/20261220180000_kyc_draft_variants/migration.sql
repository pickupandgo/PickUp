-- Draft selection only. Registered vehicles and pricing categories are unchanged.
ALTER TABLE drivers DROP CONSTRAINT ck_driver_category_draft,
 ADD CONSTRAINT ck_driver_category_draft CHECK (selected_vehicle_category IS NULL OR selected_vehicle_category IN (
 'TWO_WHEELER','THREE_WHEELER','FOUR_WHEELER','MINI_TRUCK','PICKUP_TRUCK',
 'PASSENGER_BIKE',
 'PASSENGER_AUTO',
 'GOODS_BIKE',
 'GOODS_3W_LIGHT',
 'GOODS_3W_STANDARD',
 'GOODS_TATA_ACE',
 'GOODS_PICKUP_1250',
 'GOODS_PICKUP_1750'));
