-- A few well-known public places so the map isn't empty on day one. Locations are
-- approximate. No ratings, codes or directions: those should come from real visits.
insert into public.bathrooms (venue, name, place_type, city, lat, lng, access) values
  ('Grainger Engineering Library', 'Main bathroom', 'library', 'Champaign', 40.11247, -88.2268, 'public'),
  ('Illini Union', 'Main bathroom', 'campus', 'Champaign', 40.10925, -88.22717, 'public'),
  ('ECE Building', 'Main bathroom', 'campus', 'Champaign', 40.11497, -88.22808, 'public'),
  ('Krannert Center', 'Main bathroom', 'venue', 'Champaign', 40.10797, -88.22405, 'public'),
  ('Foellinger Auditorium', 'Main bathroom', 'campus', 'Champaign', 40.10585, -88.22723, 'public'),
  ('ARC', 'Main bathroom', 'campus', 'Champaign', 40.10108, -88.23612, 'customers'),
  ('Chicago Cultural Center', 'Main bathroom', 'venue', 'Chicago', 41.8838, -87.6249, 'public'),
  ('Harold Washington Library', 'Main bathroom', 'library', 'Chicago', 41.8763, -87.6282, 'public'),
  ('Union Station', 'Main bathroom', 'transit', 'Chicago', 41.8787, -87.6403, 'public'),
  ('Bryant Park', 'Main bathroom', 'park', 'New York', 40.7541, -73.9831, 'public'),
  ('New York Public Library', 'Main bathroom', 'library', 'New York', 40.7532, -73.9822, 'public'),
  ('Grand Central Terminal', 'Main bathroom', 'transit', 'New York', 40.7527, -73.9772, 'public'),
  ('Ferry Building', 'Main bathroom', 'transit', 'San Francisco', 37.7955, -122.3937, 'public'),
  ('SF Main Library', 'Main bathroom', 'library', 'San Francisco', 37.779, -122.4158, 'public');
