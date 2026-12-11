-- Restores the objects. They held no data, except the constant
-- escrow_transactions.transaction_type label, which is not restored.
CREATE INDEX IF NOT EXISTS idx_hotel_images_hotel_id ON hotel_industry.hotel_images (hotel_id);
CREATE INDEX IF NOT EXISTS idx_rooms_hotel_id        ON hotel_industry.rooms (hotel_id);
CREATE INDEX IF NOT EXISTS idx_room_types_name       ON hotel_industry.room_types (name);

ALTER TABLE hotel_industry.escrow_transactions
  ADD COLUMN IF NOT EXISTS transaction_type VARCHAR(150),
  ADD COLUMN IF NOT EXISTS http_status_code INTEGER,
  ADD COLUMN IF NOT EXISTS escrow_payload   JSONB,
  ADD COLUMN IF NOT EXISTS fund_payload     JSONB;
CREATE INDEX IF NOT EXISTS idx_escrow_transactions_type ON hotel_industry.escrow_transactions (transaction_type);

ALTER TABLE hotel_industry.reservations ADD COLUMN IF NOT EXISTS reservation_id UUID;

-- Create Hotel Industry pricing rules table
CREATE TABLE hotel_industry.pricing_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    rule_name VARCHAR(100) NOT NULL,
    rule_type VARCHAR(50) NOT NULL,        -- 'ROOM_DEPOSIT', 'BOOKING_FEE', 'CANCELLATION_FEE', 'SERVICE_FEE', 'SEASONAL_RATE'
    currency VARCHAR(10) NOT NULL,         -- 'USD', 'EUR', 'USDC', etc.
    
    -- Pricing configuration
    base_amount DECIMAL(20,7) DEFAULT 0,   -- Fixed fee amount
    percentage DECIMAL(5,4) DEFAULT 0,     -- Percentage fee (e.g., 0.050 = 5%)
    min_amount DECIMAL(20,7) DEFAULT 0,    -- Minimum fee amount
    max_amount DECIMAL(20,7) DEFAULT 999999999, -- Maximum fee amount
    
    -- Hotel-specific fields
    room_type VARCHAR(50),                 -- 'STANDARD', 'DELUXE', 'SUITE', 'PRESIDENTIAL'
    season VARCHAR(30),                    -- 'HIGH_SEASON', 'LOW_SEASON', 'PEAK', 'OFF_PEAK'
    advance_booking_days INTEGER,          -- Days in advance for early booking discounts
    
    -- Rule management
    priority INTEGER DEFAULT 100,          -- Lower number = higher priority
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    
    -- Ensure unique rule per type/currency combination
    CONSTRAINT unique_hotel_rule_type_currency UNIQUE (rule_type, currency, room_type, season)
);

-- Performance indexes for common query patterns
CREATE INDEX idx_hotel_pricing_rules_type_currency_active 
ON hotel_industry.pricing_rules(rule_type, currency, is_active)
WHERE is_active = true;

CREATE INDEX idx_hotel_pricing_rules_room_season 
ON hotel_industry.pricing_rules(room_type, season, is_active)
WHERE is_active = true;

CREATE INDEX idx_hotel_pricing_rules_priority 
ON hotel_industry.pricing_rules(priority, is_active)
WHERE is_active = true;

CREATE INDEX idx_hotel_pricing_rules_advance_booking 
ON hotel_industry.pricing_rules(advance_booking_days, is_active)
WHERE is_active = true AND advance_booking_days IS NOT NULL;

-- Auto-update timestamp trigger
CREATE TRIGGER update_hotel_pricing_rules_updated_at
    BEFORE UPDATE ON hotel_industry.pricing_rules
    FOR EACH ROW EXECUTE FUNCTION hotel_industry.set_updated_at();

-- Add helpful comment
COMMENT ON TABLE hotel_industry.pricing_rules IS 
'Pricing rules for Hotel Industry tenant - supports room deposits, booking fees, seasonal rates, and hospitality-specific pricing models';

CREATE TABLE IF NOT EXISTS hotel_industry.escrow_transaction_users (
    id                     UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_email             VARCHAR(150) REFERENCES hotel_industry.users(email) ON DELETE RESTRICT,
    escrow_transaction_id  UUID REFERENCES hotel_industry.escrow_transactions(id) ON DELETE CASCADE,
    role                   VARCHAR(20),
    status                 VARCHAR(20),
    is_primary             BOOLEAN NOT NULL DEFAULT false,
    funded_at              TIMESTAMPTZ,
    funding_status         VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT unique_escrow_user_role UNIQUE (escrow_transaction_id, user_email, role)
);

CREATE INDEX IF NOT EXISTS idx_escrow_transaction_users_transaction_id ON hotel_industry.escrow_transaction_users (escrow_transaction_id);
CREATE INDEX IF NOT EXISTS idx_escrow_transaction_users_user_email     ON hotel_industry.escrow_transaction_users (user_email);
CREATE INDEX IF NOT EXISTS idx_escrow_transaction_users_funding_status ON hotel_industry.escrow_transaction_users (funding_status);

CREATE TRIGGER escrow_transaction_users_set_updated_at
  BEFORE UPDATE ON hotel_industry.escrow_transaction_users
  FOR EACH ROW EXECUTE FUNCTION hotel_industry.set_updated_at();

-- Payload sent to TrustlessWork's fund-escrow API, tracked per transaction.
ALTER TABLE hotel_industry.escrow_transactions ADD COLUMN IF NOT EXISTS fund_payload JSONB;
