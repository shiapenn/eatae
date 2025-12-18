import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { User } from '@supabase/supabase-js';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { Plus, Calendar, Users, Trash2, Eye, Loader2, ChefHat } from 'lucide-react';
import { CURRENCIES } from '@/types/menu';
import { cn } from '@/lib/utils';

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

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      setUser(session?.user ?? null);
      if (!session?.user) {
        navigate('/auth');
      }
    });

    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null);
      if (!session?.user) {
        navigate('/auth');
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

  const handleDelete = async (id: string) => {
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
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <button 
            onClick={() => navigate('/')}
            className="text-xl font-serif text-charcoal hover:text-gold transition-colors"
          >
            WhatEat
          </button>
          <nav className="flex items-center gap-6">
            <button 
              onClick={() => navigate('/menu-library')}
              className="text-sm text-gold font-medium"
            >
              Menu
            </button>
            <button 
              onClick={() => navigate('/account')}
              className="text-sm text-stone hover:text-charcoal transition-colors"
            >
              Account
            </button>
          </nav>
        </div>
      </header>

      <div className="pt-24 pb-12 px-6">
        <div className="max-w-4xl mx-auto">
          <div className="flex items-center justify-between mb-8">
            <div>
              <h1 className="text-3xl font-serif text-charcoal mb-2">My Menus</h1>
              <p className="text-stone text-sm">Your saved menu collection</p>
            </div>
            <Button 
              variant="hero" 
              onClick={() => navigate('/')}
              className="gap-2"
            >
              <Plus className="w-4 h-4" />
              Generate Menu
            </Button>
          </div>

          {menus.length === 0 ? (
            <div className="text-center py-20 bg-card rounded-lg border border-stone/10">
              <ChefHat className="w-16 h-16 mx-auto text-stone/30 mb-4" />
              <h2 className="text-xl font-serif text-charcoal mb-2">No saved menus yet</h2>
              <p className="text-stone text-sm mb-6">
                Create your first one in under 30 seconds.
              </p>
              <Button variant="hero" onClick={() => navigate('/')}>
                Generate Menu
              </Button>
            </div>
          ) : (
            <div className="grid gap-4">
              {menus.map((menu) => (
                <div 
                  key={menu.id}
                  className="bg-card rounded-lg border border-stone/10 p-6 hover:border-gold/30 transition-colors"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <h3 className="text-xl font-serif text-charcoal mb-1 truncate">
                        {menu.menu_name}
                      </h3>
                      {menu.carte_blanche_symbol && (
                        <p className="text-gold text-sm mb-3">{menu.carte_blanche_symbol}</p>
                      )}
                      <div className="flex flex-wrap items-center gap-4 text-sm text-stone">
                        <span className="flex items-center gap-1.5">
                          <Calendar className="w-4 h-4" />
                          {new Date(menu.dining_date).toLocaleDateString('en-US', { 
                            month: 'short', 
                            day: 'numeric', 
                            year: 'numeric' 
                          })}
                        </span>
                        <span className="flex items-center gap-1.5">
                          <Users className="w-4 h-4" />
                          {menu.diners} {menu.diners === 1 ? 'person' : 'persons'}
                        </span>
                        <span>
                          {getCurrencySymbol(menu.currency)}{menu.budget} / person
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="minimal"
                        size="sm"
                        onClick={() => handleView(menu)}
                      >
                        <Eye className="w-4 h-4 mr-1.5" />
                        View
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-stone hover:text-red-500"
                        onClick={() => handleDelete(menu.id)}
                        disabled={deletingId === menu.id}
                      >
                        {deletingId === menu.id ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Trash2 className="w-4 h-4" />
                        )}
                      </Button>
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
