import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { User } from '@supabase/supabase-js';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { Plus, Calendar, Users, Trash2, Loader2, ChefHat, MapPin, Clock } from 'lucide-react';
import { CURRENCIES } from '@/types/menu';
import { cn } from '@/lib/utils';
import { UserDropdown } from '@/components/UserDropdown';

interface SavedMenu {
  id: string;
  menu_name: string;
  carte_blanche_phrase: string;
  carte_blanche_symbol: string | null;
  dining_date: string;
  diners: number;
  location: string;
  budget: number;
  currency: string;
  menu_data: any;
  input_data: any;
  created_at: string;
}

export default function MenuLibrary() {
  const navigate = useNavigate();
  const [user, setUser] = useState<User | null>(null);
  const [menus, setMenus] = useState<SavedMenu[]>([]);
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      setUser(session?.user ?? null);
      if (!session?.user) {
        navigate('/');
      }
    });

    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null);
      if (!session?.user) {
        navigate('/');
      }
    });

    return () => subscription.unsubscribe();
  }, [navigate]);

  useEffect(() => {
    if (user) {
      fetchMenus();
    }
  }, [user]);

  const fetchMenus = async () => {
    try {
      const { data, error } = await supabase
        .from('saved_menus')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;
      setMenus(data || []);
    } catch (error) {
      console.error('Error fetching menus:', error);
      toast.error('Failed to load menus');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setDeletingId(id);
    try {
      const { error } = await supabase
        .from('saved_menus')
        .delete()
        .eq('id', id);

      if (error) throw error;
      setMenus(menus.filter(m => m.id !== id));
      toast.success('Menu deleted');
    } catch (error) {
      console.error('Error deleting menu:', error);
      toast.error('Failed to delete menu');
    } finally {
      setDeletingId(null);
    }
  };

  const handleView = (menu: SavedMenu) => {
    // Navigate to index and pass menu data via state
    navigate('/', { state: { viewMenu: menu } });
  };

  const getCurrencySymbol = (code: string) => {
    return CURRENCIES.find(c => c.code === code)?.symbol || '$';
  };

  const formatCreatedAt = (dateStr: string) => {
    const date = new Date(dateStr);
    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  };

  if (loading) {
    return (
      <main className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-gold" />
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-background">
      {/* Header */}
      <header className="fixed top-0 left-0 right-0 z-50 bg-background/80 backdrop-blur-sm border-b border-stone/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between">
          <div className="flex items-center gap-4 sm:gap-6">
            <button 
              onClick={() => navigate('/')}
              className="text-lg sm:text-xl font-serif text-charcoal hover:text-gold transition-colors"
            >
              WhatEat
            </button>
            <button 
              onClick={() => navigate('/menu-library')}
              className="text-xs sm:text-sm text-gold font-medium"
            >
              Menu
            </button>
          </div>
          <div className="flex items-center gap-2 sm:gap-3">
            {user && <UserDropdown user={user} />}
          </div>
        </div>
      </header>

      <div className="pt-20 sm:pt-24 pb-8 sm:pb-12 px-4 sm:px-6">
        <div className="max-w-4xl mx-auto">
          <div className="flex items-center justify-between gap-4 mb-6 sm:mb-8">
            <div className="min-w-0">
              <h1 className="text-2xl sm:text-3xl font-serif text-charcoal mb-1 sm:mb-2">My Menus</h1>
              <p className="text-stone text-xs sm:text-sm">Your saved menu collection</p>
            </div>
            <Button 
              variant="hero" 
              size="sm"
              onClick={() => navigate('/', { state: { startInput: true } })}
              className="gap-1.5 sm:gap-2 flex-shrink-0 h-9 sm:h-10 px-3 sm:px-4"
            >
              <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              <span className="hidden sm:inline">Create</span>
              <span className="sm:hidden">New</span>
            </Button>
          </div>

          {menus.length === 0 ? (
            <div className="text-center py-24 px-8">
              <div className="relative inline-block mb-8">
                <div className="absolute inset-0 bg-gold/5 rounded-full blur-2xl scale-150" />
                <div className="relative w-24 h-24 bg-gradient-to-br from-gold/20 to-gold/5 rounded-full flex items-center justify-center mx-auto border border-gold/20">
                  <ChefHat className="w-12 h-12 text-gold/60" />
                </div>
              </div>
              <h2 className="text-2xl font-serif text-charcoal mb-3">Your menu collection is empty</h2>
              <p className="text-stone text-sm mb-8 max-w-xs mx-auto leading-relaxed">
                Generate personalized menus with seasonal ingredients and local flavors.
              </p>
              <Button 
                variant="hero" 
                size="lg"
                onClick={() => navigate('/', { state: { startInput: true } })}
                className="gap-2"
              >
                <Plus className="w-4 h-4" />
                Create Your First Menu
              </Button>
            </div>
          ) : (
            <div className="grid gap-3 sm:gap-4">
              {menus.map((menu) => (
                <div 
                  key={menu.id}
                  className="bg-card rounded-lg border border-stone/10 p-3 sm:p-6 hover:border-gold/30 transition-colors relative"
                  onMouseEnter={() => setHoveredId(menu.id)}
                  onMouseLeave={() => setHoveredId(null)}
                >
                  <div className="flex flex-col gap-2 sm:gap-4">
                    {/* Top: Title and Delete */}
                    <div className="flex items-start justify-between gap-2 sm:gap-4">
                      <div className="flex-1 min-w-0">
                        <h3 className={cn(
                          "text-base sm:text-xl text-charcoal mb-0.5 sm:mb-1 truncate",
                          /[\u4e00-\u9fff]/.test(menu.menu_name) ? "font-serif-cn" : "font-serif"
                        )}>
                          {menu.menu_name}
                        </h3>
                      </div>
                      {/* Delete button - always visible on mobile, hover on desktop */}
                      <Button
                        variant="ghost"
                        size="icon"
                        className={cn(
                          "text-stone hover:text-red-500 transition-opacity h-8 w-8 sm:h-9 sm:w-9",
                          hoveredId === menu.id ? "opacity-100" : "sm:opacity-0 opacity-100"
                        )}
                        onClick={(e) => handleDelete(menu.id, e)}
                        disabled={deletingId === menu.id}
                      >
                        {deletingId === menu.id ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Trash2 className="w-4 h-4" />
                        )}
                      </Button>
                    </div>

                    {/* Middle: Meta info - Location, Date, Guests, Budget */}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 sm:gap-x-4 sm:gap-y-2 text-xs sm:text-sm text-stone">
                      <span className="flex items-center gap-1 sm:gap-1.5">
                        <MapPin className="w-3.5 h-3.5 sm:w-4 sm:h-4 flex-shrink-0" />
                        <span className="truncate max-w-[120px] sm:max-w-none">{menu.location}</span>
                      </span>
                      <span className="flex items-center gap-1 sm:gap-1.5">
                        <Calendar className="w-3.5 h-3.5 sm:w-4 sm:h-4 flex-shrink-0" />
                        {new Date(menu.dining_date).toLocaleDateString('en-US', { 
                          month: 'short', 
                          day: 'numeric', 
                          year: 'numeric' 
                        })}
                      </span>
                      <span className="flex items-center gap-1 sm:gap-1.5">
                        <Users className="w-3.5 h-3.5 sm:w-4 sm:h-4 flex-shrink-0" />
                        {menu.diners}
                      </span>
                      <span className="text-xs sm:text-sm">
                        {getCurrencySymbol(menu.currency)}{menu.budget}/person
                      </span>
                    </div>

                    {/* Bottom: Details button and Created at */}
                    <div className="flex items-center justify-between pt-2 sm:pt-3 border-t border-stone/10">
                      <Button
                        variant="minimal"
                        size="sm"
                        onClick={() => handleView(menu)}
                        className="text-xs sm:text-sm h-8"
                      >
                        Details
                      </Button>
                      <span className="flex items-center gap-1 sm:gap-1.5 text-[10px] sm:text-xs text-stone">
                        <Clock className="w-3 h-3" />
                        <span className="hidden sm:inline">{formatCreatedAt(menu.created_at)}</span>
                        <span className="sm:hidden">{new Date(menu.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
