import {createClient} from '@supabase/supabase-js';
// Public project URL and publishable key only. Row-level security protects the data.
export const db=createClient('https://rgmrgecmrzszywmstqzw.supabase.co','sb_publishable_mybVqLoBJIaEuFwIFw46ew_jEw2ndhc');
