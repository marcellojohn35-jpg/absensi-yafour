// Only synthetic data is permitted in this demo.
const firstEight=[['Dina Pratama','X-1'],['Raka Wijaya','XI-4'],['Nadia Putri','XI-4'],['Faris Aditya','XII-2'],['Nala Sari','X-1'],['Bayu Ramadhan','XI-4'],['Alya Mutiara','XII-2'],['Rian Saputra','X-1']];
export const students=Array.from({length:458},(_,i)=>({id:i+1,name:firstEight[i]?.[0]??'Siswa Demo '+String(i+1).padStart(3,'0'),kelas:firstEight[i]?.[1]??(['X','XI','XII'][Math.floor(i/4)%3]+'-'+(i%4+1)),token:'YF-DEMO-'+String(i+1).padStart(2,'0')}));
